import type {
  CustomElementRegistry,
  Document,
  GetHTMLOptions,
  Location,
  ShadowRoot,
} from "@palim/core";
import { CSSStyleSheet, DocumentType, Text } from "@palim/core";

import type {
  EngineObject,
  EngineResult,
  EngineValue,
  JavaScriptEngineAdapter,
} from "./adapter.js";
import { FORWARD_PROXY_TRAP, normal, thrown } from "./adapter.js";
import type { DOMRealmBindingContext } from "./dom-realm-binding-context.js";
import { createRealmHTMLWritableStream } from "./dom-realm-html-streaming.js";

interface AdoptedStyleSheetsArray {
  readonly target: EngineObject;
  readonly proxy: EngineObject;
}

const LOCATION_OBJECTS = new WeakMap<
  JavaScriptEngineAdapter,
  WeakMap<Location, EngineObject>
>();

export function registerLocationObject(
  engine: JavaScriptEngineAdapter,
  location: Location,
  object: EngineObject,
): void {
  let objects = LOCATION_OBJECTS.get(engine);
  if (objects === undefined) {
    objects = new WeakMap();
    LOCATION_OBJECTS.set(engine, objects);
  }
  objects.set(location, object);
}

const ADOPTED_STYLE_SHEET_ARRAYS = new WeakMap<
  DOMRealmBindingContext,
  WeakMap<Document | ShadowRoot, AdoptedStyleSheetsArray>
>();

function adoptedStyleSheetArrays(
  binding: DOMRealmBindingContext,
): WeakMap<Document | ShadowRoot, AdoptedStyleSheetsArray> {
  let arrays = ADOPTED_STYLE_SHEET_ARRAYS.get(binding);
  if (arrays === undefined) {
    arrays = new WeakMap();
    ADOPTED_STYLE_SHEET_ARRAYS.set(binding, arrays);
  }
  return arrays;
}

function updateAdoptedStyleSheetArray(
  binding: DOMRealmBindingContext,
  array: EngineObject,
  sheets: readonly CSSStyleSheet[],
): EngineResult<EngineValue> {
  const length = binding.engine.defineDataProperty(
    binding.realm,
    array,
    "length",
    binding.engine.fromPrimitive(0),
    { configurable: false, enumerable: false, writable: true },
  );
  if (length.type === "throw") {
    return length;
  }
  for (const [index, sheet] of sheets.entries()) {
    const result = binding.engine.defineDataProperty(
      binding.realm,
      array,
      String(index),
      binding.wrap(sheet),
      { configurable: true, enumerable: true, writable: true },
    );
    if (result.type === "throw") {
      return result;
    }
  }
  return binding.primitive(true);
}

function adoptedStyleSheetsArray(
  binding: DOMRealmBindingContext,
  root: Document | ShadowRoot,
): EngineObject {
  const arrays = adoptedStyleSheetArrays(binding);
  const existing = arrays.get(root);
  if (existing !== undefined) {
    return existing.proxy;
  }
  const target = binding.engine.createArray(
    binding.realm,
    root.adoptedStyleSheets.map((sheet) => binding.wrap(sheet)),
  );
  const synchronize = (): EngineResult<EngineValue> => {
    const values = binding.context.iterableValues(target);
    if (values.type === "throw") {
      return values;
    }
    if (values.value === null) {
      return binding.typeError("adoptedStyleSheets must remain iterable");
    }
    const sheets: CSSStyleSheet[] = [];
    for (const value of values.value) {
      const object = binding.interfaceObject(value);
      if (!(object instanceof CSSStyleSheet)) {
        return binding.typeError(
          "adoptedStyleSheets entries must be CSSStyleSheet objects",
        );
      }
      sheets.push(object);
    }
    return binding.domOperationResult(() => {
      root.adoptedStyleSheets = sheets;
      return binding.primitive(true);
    });
  };
  const proxy = binding.engine.createProxy(binding.realm, target, {
    set: (argumentsList) => {
      const property = binding.engine.asString(
        argumentsList[1] ?? binding.engine.fromPrimitive(undefined),
      );
      if (property === null) {
        return FORWARD_PROXY_TRAP;
      }
      const result = binding.engine.defineDataProperty(
        binding.realm,
        target,
        property,
        argumentsList[2] ?? binding.engine.fromPrimitive(undefined),
        {
          configurable: property !== "length",
          enumerable: property !== "length",
          writable: true,
        },
      );
      return result.type === "throw" ? result : synchronize();
    },
    defineProperty: () => FORWARD_PROXY_TRAP,
    deleteProperty: () => FORWARD_PROXY_TRAP,
  });
  arrays.set(root, { target, proxy });
  return proxy;
}

function adoptedStyleSheetSequence(
  binding: DOMRealmBindingContext,
  value: EngineValue | undefined,
): EngineResult<readonly CSSStyleSheet[]> {
  const sequence = value === undefined ? null : binding.engine.asObject(value);
  if (sequence === null) {
    return thrown(
      binding.engine.createTypeError(
        binding.realm,
        "adoptedStyleSheets must be a sequence",
      ),
    );
  }
  const values = binding.context.iterableValues(sequence);
  if (values.type === "throw") {
    return values;
  }
  if (values.value === null) {
    return thrown(
      binding.engine.createTypeError(
        binding.realm,
        "adoptedStyleSheets must be iterable",
      ),
    );
  }
  const sheets: CSSStyleSheet[] = [];
  for (const item of values.value) {
    const object = binding.interfaceObject(item);
    if (!(object instanceof CSSStyleSheet)) {
      return thrown(
        binding.engine.createTypeError(
          binding.realm,
          "adoptedStyleSheets entries must be CSSStyleSheet objects",
        ),
      );
    }
    sheets.push(object);
  }
  return normal(sheets);
}

function installAdoptedStyleSheetsAttribute(
  binding: DOMRealmBindingContext,
  prototype: EngineObject,
  root: (value: EngineValue) => Document | ShadowRoot | null,
): void {
  binding.attribute(
    prototype,
    "adoptedStyleSheets",
    (thisValue) => {
      const target = root(thisValue);
      return target === null
        ? binding.typeError("Invalid adoptedStyleSheets receiver")
        : normal(adoptedStyleSheetsArray(binding, target));
    },
    (thisValue, argumentsList) => {
      const target = root(thisValue);
      if (target === null) {
        return binding.typeError("Invalid adoptedStyleSheets receiver");
      }
      const sheets = adoptedStyleSheetSequence(binding, argumentsList[0]);
      if (sheets.type === "throw") {
        return sheets;
      }
      return binding.domOperationResult(() => {
        target.adoptedStyleSheets = sheets.value;
        const existing = adoptedStyleSheetArrays(binding).get(target);
        return existing === undefined
          ? binding.undefined()
          : updateAdoptedStyleSheetArray(
              binding,
              existing.target,
              sheets.value,
            );
      });
    },
  );
}

function shadowRootSequenceMember(
  binding: DOMRealmBindingContext,
  object: EngineObject,
): EngineResult<readonly ShadowRoot[] | undefined> {
  const value = binding.engine.get(binding.realm, object, "shadowRoots");
  if (value.type === "throw") {
    return thrown(value.value);
  }
  if (binding.engine.isUndefined(value.value)) {
    return normal(undefined);
  }
  const sequence = binding.engine.asObject(value.value);
  if (sequence === null) {
    return thrown(
      binding.engine.createTypeError(
        binding.realm,
        "shadowRoots must be a sequence",
      ),
    );
  }
  const values = binding.context.iterableValues(sequence);
  if (values.type === "throw") {
    return thrown(values.value);
  }
  if (values.value === null) {
    return thrown(
      binding.engine.createTypeError(
        binding.realm,
        "shadowRoots must be iterable",
      ),
    );
  }
  const shadowRoots: ShadowRoot[] = [];
  for (const item of values.value) {
    const shadowRoot = binding.shadowRoot(item);
    if (shadowRoot === null) {
      return thrown(
        binding.engine.createTypeError(
          binding.realm,
          "shadowRoots entries must be ShadowRoot objects",
        ),
      );
    }
    shadowRoots.push(shadowRoot);
  }
  return normal(shadowRoots);
}

function getHTMLOptions(
  binding: DOMRealmBindingContext,
  value: EngineValue | undefined,
): EngineResult<GetHTMLOptions> {
  if (
    value === undefined ||
    binding.engine.isUndefined(value) ||
    binding.engine.isNull(value)
  ) {
    return normal({});
  }
  const object = binding.engine.asObject(value);
  if (object === null) {
    return thrown(
      binding.engine.createTypeError(
        binding.realm,
        "GetHTMLOptions must be an object",
      ),
    );
  }
  const serializableValue = binding.engine.get(
    binding.realm,
    object,
    "serializableShadowRoots",
  );
  if (serializableValue.type === "throw") {
    return thrown(serializableValue.value);
  }
  const shadowRoots = shadowRootSequenceMember(binding, object);
  if (shadowRoots.type === "throw") {
    return shadowRoots;
  }
  return normal({
    serializableShadowRoots: binding.engine.toBoolean(serializableValue.value),
    ...(shadowRoots.value === undefined
      ? {}
      : { shadowRoots: shadowRoots.value }),
  });
}

export function installNodeMembers(binding: DOMRealmBindingContext): void {
  binding.attribute(binding.nodePrototype, "nodeType", (thisValue) => {
    const node = binding.node(thisValue);
    return node === null
      ? binding.typeError("Invalid Node receiver")
      : binding.primitive(node.nodeType);
  });
  binding.attribute(binding.nodePrototype, "nodeName", (thisValue) => {
    const node = binding.node(thisValue);
    return node === null
      ? binding.typeError("Invalid Node receiver")
      : binding.primitive(node.nodeName);
  });
  binding.attribute(binding.nodePrototype, "parentNode", (thisValue) => {
    const node = binding.node(thisValue);
    return node === null
      ? binding.typeError("Invalid Node receiver")
      : binding.platformValue(node.parentNode);
  });
  binding.attribute(binding.nodePrototype, "parentElement", (thisValue) => {
    const node = binding.node(thisValue);
    return node === null
      ? binding.typeError("Invalid Node receiver")
      : binding.platformValue(node.parentElement);
  });
  binding.attribute(binding.nodePrototype, "ownerDocument", (thisValue) => {
    const node = binding.node(thisValue);
    return node === null
      ? binding.typeError("Invalid Node receiver")
      : binding.platformValue(node.ownerDocument);
  });
  binding.attribute(binding.nodePrototype, "baseURI", (thisValue) => {
    const node = binding.node(thisValue);
    return node === null
      ? binding.typeError("Invalid Node receiver")
      : binding.primitive(node.baseURI);
  });
  binding.attribute(binding.nodePrototype, "isConnected", (thisValue) => {
    const node = binding.node(thisValue);
    return node === null
      ? binding.typeError("Invalid Node receiver")
      : binding.primitive(node.isConnected);
  });
  for (const name of [
    "firstChild",
    "lastChild",
    "previousSibling",
    "nextSibling",
  ] as const) {
    binding.attribute(binding.nodePrototype, name, (thisValue) => {
      const node = binding.node(thisValue);
      return node === null
        ? binding.typeError("Invalid Node receiver")
        : binding.platformValue(node[name]);
    });
  }
  binding.attribute(binding.nodePrototype, "childNodes", (thisValue) => {
    const node = binding.node(thisValue);
    return node === null
      ? binding.typeError("Invalid Node receiver")
      : normal(binding.wrap(node.childNodes));
  });
  binding.attribute(
    binding.nodePrototype,
    "textContent",
    (thisValue) => {
      const node = binding.node(thisValue);
      return node === null
        ? binding.typeError("Invalid Node receiver")
        : binding.primitive(node.textContent);
    },
    (thisValue, argumentsList) => {
      const node = binding.node(thisValue);
      if (node === null) {
        return binding.typeError("Invalid Node receiver");
      }
      const value = binding.nullableStringArgument(
        argumentsList,
        0,
        "textContent",
      );
      if (value.type === "throw") {
        return value;
      }
      node.textContent = value.value;
      return binding.undefined();
    },
  );
  binding.attribute(
    binding.nodePrototype,
    "nodeValue",
    (thisValue) => {
      const node = binding.node(thisValue);
      return node === null
        ? binding.typeError("Invalid Node receiver")
        : binding.primitive(node.nodeValue);
    },
    (thisValue, argumentsList) => {
      const node = binding.node(thisValue);
      if (node === null) {
        return binding.typeError("Invalid Node receiver");
      }
      const value = binding.nullableStringArgument(
        argumentsList,
        0,
        "nodeValue",
      );
      if (value.type === "throw") {
        return value;
      }
      node.nodeValue = value.value;
      return binding.undefined();
    },
  );
  binding.method(
    binding.nodePrototype,
    "appendChild",
    1,
    (thisValue, argumentsList) => {
      const node = binding.node(thisValue);
      const childValue = argumentsList[0];
      const child = childValue === undefined ? null : binding.node(childValue);
      if (node === null || child === null) {
        return binding.typeError("The argument is not a Node");
      }
      return binding.domOperationResult(() =>
        normal(binding.wrap(node.appendChild(child))),
      );
    },
  );
  binding.method(
    binding.nodePrototype,
    "removeChild",
    1,
    (thisValue, argumentsList) => {
      const node = binding.node(thisValue);
      const childValue = argumentsList[0];
      const child = childValue === undefined ? null : binding.node(childValue);
      if (node === null || child === null) {
        return binding.typeError("The argument is not a Node");
      }
      return binding.domOperationResult(() =>
        normal(binding.wrap(node.removeChild(child))),
      );
    },
  );
  binding.method(
    binding.nodePrototype,
    "replaceChild",
    2,
    (thisValue, argumentsList) => {
      const node = binding.node(thisValue);
      const replacementValue = argumentsList[0];
      const childValue = argumentsList[1];
      const replacement =
        replacementValue === undefined ? null : binding.node(replacementValue);
      const child = childValue === undefined ? null : binding.node(childValue);
      if (node === null) {
        return binding.typeError("Invalid Node receiver");
      }
      if (replacement === null || child === null) {
        return binding.typeError("The argument is not a Node");
      }
      return binding.domOperationResult(() =>
        normal(binding.wrap(node.replaceChild(replacement, child))),
      );
    },
  );
  binding.method(
    binding.nodePrototype,
    "insertBefore",
    2,
    (thisValue, argumentsList) => {
      const node = binding.node(thisValue);
      const childValue = argumentsList[0];
      const child = childValue === undefined ? null : binding.node(childValue);
      if (node === null || child === null) {
        return binding.typeError("The argument is not a Node");
      }
      const referenceValue = argumentsList[1];
      const reference =
        referenceValue === undefined || binding.engine.isNull(referenceValue)
          ? null
          : binding.node(referenceValue);
      if (referenceValue === undefined || reference === null) {
        if (
          referenceValue !== undefined &&
          !binding.engine.isNull(referenceValue)
        ) {
          return binding.typeError("The reference is not a Node");
        }
      }
      return binding.domOperationResult(() =>
        normal(binding.wrap(node.insertBefore(child, reference))),
      );
    },
  );
  binding.method(binding.nodePrototype, "hasChildNodes", 0, (thisValue) => {
    const node = binding.node(thisValue);
    return node === null
      ? binding.typeError("Invalid Node receiver")
      : binding.primitive(node.firstChild !== null);
  });
  binding.method(binding.nodePrototype, "normalize", 0, (thisValue) => {
    const node = binding.node(thisValue);
    if (node === null) {
      return binding.typeError("Invalid Node receiver");
    }
    node.normalize();
    return binding.undefined();
  });
  binding.method(
    binding.nodePrototype,
    "getRootNode",
    0,
    (thisValue, argumentsList) => {
      const node = binding.node(thisValue);
      if (node === null) {
        return binding.typeError("Invalid Node receiver");
      }
      const optionsValue = argumentsList[0];
      let composed = false;
      if (
        optionsValue !== undefined &&
        !binding.engine.isUndefined(optionsValue) &&
        !binding.engine.isNull(optionsValue)
      ) {
        const options = binding.engine.asObject(optionsValue);
        if (options === null) {
          return binding.typeError("getRootNode options is not an object");
        }
        const composedValue = binding.engine.get(
          binding.realm,
          options,
          "composed",
        );
        if (composedValue.type === "throw") {
          return composedValue;
        }
        composed = binding.engine.toBoolean(composedValue.value);
      }
      return normal(binding.wrap(node.getRootNode({ composed })));
    },
  );
  for (const name of ["contains", "isEqualNode", "isSameNode"] as const) {
    binding.method(
      binding.nodePrototype,
      name,
      1,
      (thisValue, argumentsList) => {
        const node = binding.node(thisValue);
        if (node === null) {
          return binding.typeError("Invalid Node receiver");
        }
        const otherValue = argumentsList[0];
        if (
          otherValue === undefined ||
          binding.engine.isUndefined(otherValue)
        ) {
          return binding.typeError(`${name} requires a Node or null`);
        }
        const other = binding.engine.isNull(otherValue)
          ? null
          : binding.node(otherValue);
        if (other === null && !binding.engine.isNull(otherValue)) {
          return binding.typeError(`${name} requires a Node or null`);
        }
        return binding.primitive(node[name](other));
      },
    );
  }
  for (const name of ["lookupPrefix", "lookupNamespaceURI"] as const) {
    binding.method(
      binding.nodePrototype,
      name,
      1,
      (thisValue, argumentsList) => {
        const node = binding.node(thisValue);
        if (node === null) {
          return binding.typeError("Invalid Node receiver");
        }
        const value = binding.nullableStringArgument(argumentsList, 0, name);
        return value.type === "throw"
          ? value
          : binding.primitive(node[name](value.value));
      },
    );
  }
  binding.method(
    binding.nodePrototype,
    "isDefaultNamespace",
    1,
    (thisValue, argumentsList) => {
      const node = binding.node(thisValue);
      if (node === null) {
        return binding.typeError("Invalid Node receiver");
      }
      const namespace = binding.nullableStringArgument(
        argumentsList,
        0,
        "isDefaultNamespace",
      );
      return namespace.type === "throw"
        ? namespace
        : binding.primitive(node.isDefaultNamespace(namespace.value));
    },
  );
  binding.method(
    binding.nodePrototype,
    "compareDocumentPosition",
    1,
    (thisValue, argumentsList) => {
      const node = binding.node(thisValue);
      const otherValue = argumentsList[0];
      const other = otherValue === undefined ? null : binding.node(otherValue);
      if (node === null) {
        return binding.typeError("Invalid Node receiver");
      }
      if (other === null) {
        return binding.typeError("compareDocumentPosition requires a Node");
      }
      return binding.primitive(node.compareDocumentPosition(other));
    },
  );
  binding.method(
    binding.nodePrototype,
    "cloneNode",
    0,
    (thisValue, argumentsList) => {
      const node = binding.node(thisValue);
      if (node === null) {
        return binding.typeError("Invalid Node receiver");
      }
      const deepValue = argumentsList[0];
      const deep =
        deepValue === undefined || binding.engine.isUndefined(deepValue)
          ? false
          : binding.engine.toBoolean(deepValue);
      return normal(binding.wrap(node.cloneNode(deep)));
    },
  );
}

export function installCharacterDataMembers(
  binding: DOMRealmBindingContext,
): void {
  binding.attribute(
    binding.characterDataPrototype,
    "data",
    (thisValue) => {
      const data = binding.characterData(thisValue);
      return data === null
        ? binding.typeError("Invalid CharacterData receiver")
        : binding.primitive(data.data);
    },
    (thisValue, argumentsList) => {
      const characterData = binding.characterData(thisValue);
      if (characterData === null) {
        return binding.typeError("Invalid CharacterData receiver");
      }
      const data = binding.legacyNullToEmptyStringArgument(
        argumentsList,
        0,
        "data",
      );
      if (data.type === "throw") {
        return data;
      }
      return binding.domOperationResult(() => {
        characterData.data = data.value;
        return binding.undefined();
      });
    },
  );
  binding.attribute(binding.characterDataPrototype, "length", (thisValue) => {
    const data = binding.characterData(thisValue);
    return data === null
      ? binding.typeError("Invalid CharacterData receiver")
      : binding.primitive(data.length);
  });
  for (const name of [
    "previousElementSibling",
    "nextElementSibling",
  ] as const) {
    binding.attribute(binding.characterDataPrototype, name, (thisValue) => {
      const data = binding.characterData(thisValue);
      return data === null
        ? binding.typeError("Invalid CharacterData receiver")
        : binding.platformValue(data[name]);
    });
  }
  for (const [name, unsafe] of [
    ["beforeHTML", false],
    ["beforeHTMLUnsafe", true],
    ["afterHTML", false],
    ["afterHTMLUnsafe", true],
    ["replaceWithHTML", false],
    ["replaceWithHTMLUnsafe", true],
  ] as const) {
    binding.method(
      binding.characterDataPrototype,
      name,
      1,
      (thisValue, argumentsList) => {
        const data = binding.characterData(thisValue);
        if (data === null) {
          return binding.typeError("Invalid CharacterData receiver");
        }
        const options = binding.htmlParsingOptions(
          argumentsList[1],
          unsafe,
          `Node ${name}`,
        );
        if (options.type === "throw") {
          return options;
        }
        const html = binding.trustedHTMLArgument(
          argumentsList,
          0,
          name,
          `Node ${name}`,
          options.value.requiresTrustedHTML,
        );
        if (html.type === "throw") {
          return html;
        }
        return binding.domOperationResult(() => {
          data[name](html.value, options.value.options);
          return binding.undefined();
        });
      },
    );
  }
  for (const [name, operation, unsafe] of [
    ["streamBeforeHTML", "before", false],
    ["streamBeforeHTMLUnsafe", "before", true],
    ["streamAfterHTML", "after", false],
    ["streamAfterHTMLUnsafe", "after", true],
    ["streamReplaceWithHTML", "replace-with", false],
    ["streamReplaceWithHTMLUnsafe", "replace-with", true],
  ] as const) {
    binding.method(
      binding.characterDataPrototype,
      name,
      0,
      (thisValue, argumentsList) => {
        const data = binding.characterData(thisValue);
        if (data === null) {
          return binding.typeError("Invalid CharacterData receiver");
        }
        const options = binding.htmlParsingOptions(
          argumentsList[0],
          unsafe,
          `Node ${name}`,
          unsafe,
        );
        return options.type === "throw"
          ? options
          : createRealmHTMLWritableStream(
              binding,
              data,
              operation,
              options.value.options,
              unsafe,
              `Node ${name}`,
              options.value.requiresTrustedHTML,
            );
      },
    );
  }
  binding.method(
    binding.characterDataPrototype,
    "substringData",
    2,
    (thisValue, argumentsList) => {
      const data = binding.characterData(thisValue);
      if (data === null) {
        return binding.typeError("Invalid CharacterData receiver");
      }
      const offset = binding.unsignedLongArgument(
        argumentsList,
        0,
        "substringData",
      );
      if (offset.type === "throw") {
        return offset;
      }
      const count = binding.unsignedLongArgument(
        argumentsList,
        1,
        "substringData",
      );
      return count.type === "throw"
        ? count
        : binding.domOperationResult(() =>
            binding.primitive(data.substringData(offset.value, count.value)),
          );
    },
  );
  binding.method(
    binding.characterDataPrototype,
    "appendData",
    1,
    (thisValue, argumentsList) => {
      const characterData = binding.characterData(thisValue);
      if (characterData === null) {
        return binding.typeError("Invalid CharacterData receiver");
      }
      const data = binding.stringArgument(argumentsList, 0, "appendData");
      if (data.type === "throw") {
        return data;
      }
      return binding.domOperationResult(() => {
        characterData.appendData(data.value);
        return binding.undefined();
      });
    },
  );
  binding.method(
    binding.characterDataPrototype,
    "insertData",
    2,
    (thisValue, argumentsList) => {
      const characterData = binding.characterData(thisValue);
      if (characterData === null) {
        return binding.typeError("Invalid CharacterData receiver");
      }
      const offset = binding.unsignedLongArgument(
        argumentsList,
        0,
        "insertData",
      );
      if (offset.type === "throw") {
        return offset;
      }
      const data = binding.stringArgument(argumentsList, 1, "insertData");
      if (data.type === "throw") {
        return data;
      }
      return binding.domOperationResult(() => {
        characterData.insertData(offset.value, data.value);
        return binding.undefined();
      });
    },
  );
  binding.method(
    binding.characterDataPrototype,
    "deleteData",
    2,
    (thisValue, argumentsList) => {
      const characterData = binding.characterData(thisValue);
      if (characterData === null) {
        return binding.typeError("Invalid CharacterData receiver");
      }
      const offset = binding.unsignedLongArgument(
        argumentsList,
        0,
        "deleteData",
      );
      if (offset.type === "throw") {
        return offset;
      }
      const count = binding.unsignedLongArgument(
        argumentsList,
        1,
        "deleteData",
      );
      if (count.type === "throw") {
        return count;
      }
      return binding.domOperationResult(() => {
        characterData.deleteData(offset.value, count.value);
        return binding.undefined();
      });
    },
  );
  binding.method(
    binding.characterDataPrototype,
    "replaceData",
    3,
    (thisValue, argumentsList) => {
      const characterData = binding.characterData(thisValue);
      if (characterData === null) {
        return binding.typeError("Invalid CharacterData receiver");
      }
      const offset = binding.unsignedLongArgument(
        argumentsList,
        0,
        "replaceData",
      );
      if (offset.type === "throw") {
        return offset;
      }
      const count = binding.unsignedLongArgument(
        argumentsList,
        1,
        "replaceData",
      );
      if (count.type === "throw") {
        return count;
      }
      const data = binding.stringArgument(argumentsList, 2, "replaceData");
      if (data.type === "throw") {
        return data;
      }
      return binding.domOperationResult(() => {
        characterData.replaceData(offset.value, count.value, data.value);
        return binding.undefined();
      });
    },
  );
  binding.installChildNodeMutationMembers(
    binding.characterDataPrototype,
    (value) => binding.characterData(value),
    "CharacterData",
  );
  binding.attribute(binding.textPrototype, "wholeText", (thisValue) => {
    const characterData = binding.characterData(thisValue);
    return characterData instanceof Text
      ? binding.primitive(characterData.wholeText)
      : binding.typeError("Invalid Text receiver");
  });
  binding.attribute(binding.textPrototype, "assignedSlot", (thisValue) => {
    const characterData = binding.characterData(thisValue);
    return characterData instanceof Text
      ? binding.platformValue(characterData.assignedSlot)
      : binding.typeError("Invalid Text receiver");
  });
  binding.method(
    binding.textPrototype,
    "splitText",
    1,
    (thisValue, argumentsList) => {
      const characterData = binding.characterData(thisValue);
      if (!(characterData instanceof Text)) {
        return binding.typeError("Invalid Text receiver");
      }
      const offset = binding.unsignedLongArgument(
        argumentsList,
        0,
        "splitText",
      );
      return offset.type === "throw"
        ? offset
        : binding.domOperationResult(() =>
            normal(binding.wrap(characterData.splitText(offset.value))),
          );
    },
  );
  binding.attribute(
    binding.processingInstructionPrototype,
    "target",
    (thisValue) => {
      const instruction = binding.processingInstruction(thisValue);
      return instruction === null
        ? binding.typeError("Invalid ProcessingInstruction receiver")
        : binding.primitive(instruction.target);
    },
  );
}

export function installAttrMembers(binding: DOMRealmBindingContext): void {
  for (const name of [
    "namespaceURI",
    "prefix",
    "localName",
    "name",
    "ownerElement",
  ] as const) {
    binding.attribute(binding.attrPrototype, name, (thisValue) => {
      const attribute = binding.attr(thisValue);
      return attribute === null
        ? binding.typeError("Invalid Attr receiver")
        : name === "ownerElement"
          ? binding.platformValue(attribute.ownerElement)
          : binding.primitive(attribute[name]);
    });
  }
  binding.attribute(binding.attrPrototype, "specified", (thisValue) => {
    const attribute = binding.attr(thisValue);
    return attribute === null
      ? binding.typeError("Invalid Attr receiver")
      : binding.primitive(true);
  });
  binding.attribute(
    binding.attrPrototype,
    "value",
    (thisValue) => {
      const attribute = binding.attr(thisValue);
      return attribute === null
        ? binding.typeError("Invalid Attr receiver")
        : binding.primitive(attribute.value);
    },
    (thisValue, argumentsList) => {
      const attribute = binding.attr(thisValue);
      if (attribute === null) {
        return binding.typeError("Invalid Attr receiver");
      }
      const value = binding.stringArgument(argumentsList, 0, "value");
      if (value.type === "throw") {
        return value;
      }
      attribute.value = value.value;
      return binding.undefined();
    },
  );
}

export function installElementMembers(binding: DOMRealmBindingContext): void {
  binding.attribute(
    binding.elementPrototype,
    "customElementRegistry",
    (thisValue) => {
      const element = binding.element(thisValue);
      return element === null
        ? binding.typeError("Invalid Element receiver")
        : normal(binding.customElementRegistryObjectForNode(element));
    },
  );
  for (const name of ["getClientRects", "getBoundingClientRect"] as const) {
    binding.method(binding.elementPrototype, name, 0, (thisValue) => {
      const element = binding.element(thisValue);
      return element === null
        ? binding.typeError("Invalid Element receiver")
        : binding.domOperationResult(() =>
            normal(binding.wrap(element[name]())),
          );
    });
  }
  binding.attribute(binding.elementPrototype, "shadowRoot", (thisValue) => {
    const element = binding.element(thisValue);
    return element === null
      ? binding.typeError("Invalid Element receiver")
      : binding.platformValue(element.shadowRoot);
  });
  binding.attribute(binding.elementPrototype, "assignedSlot", (thisValue) => {
    const element = binding.element(thisValue);
    return element === null
      ? binding.typeError("Invalid Element receiver")
      : binding.platformValue(element.assignedSlot);
  });
  binding.method(
    binding.elementPrototype,
    "attachShadow",
    1,
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const initValue = argumentsList[0];
      if (
        initValue === undefined ||
        binding.engine.isUndefined(initValue) ||
        binding.engine.isNull(initValue)
      ) {
        return binding.typeError("attachShadow requires an init dictionary");
      }
      const init = binding.engine.asObject(initValue);
      if (init === null) {
        return binding.typeError("ShadowRootInit must be an object");
      }
      const modeValue = binding.engine.get(binding.realm, init, "mode");
      if (modeValue.type === "throw") {
        return modeValue;
      }
      const mode = binding.engine.toString(binding.realm, modeValue.value);
      if (mode.type === "throw") {
        return mode;
      }
      if (mode.value !== "open" && mode.value !== "closed") {
        return binding.typeError("ShadowRootInit.mode must be open or closed");
      }
      const shadowMode: "open" | "closed" = mode.value;
      const delegatesFocusValue = binding.engine.get(
        binding.realm,
        init,
        "delegatesFocus",
      );
      if (delegatesFocusValue.type === "throw") {
        return delegatesFocusValue;
      }
      const delegatesFocus = binding.engine.toBoolean(
        delegatesFocusValue.value,
      );
      const clonableValue = binding.engine.get(binding.realm, init, "clonable");
      if (clonableValue.type === "throw") {
        return clonableValue;
      }
      const clonable = binding.engine.toBoolean(clonableValue.value);
      const serializableValue = binding.engine.get(
        binding.realm,
        init,
        "serializable",
      );
      if (serializableValue.type === "throw") {
        return serializableValue;
      }
      const serializable = binding.engine.toBoolean(serializableValue.value);
      const slotAssignmentValue = binding.engine.get(
        binding.realm,
        init,
        "slotAssignment",
      );
      if (slotAssignmentValue.type === "throw") {
        return slotAssignmentValue;
      }
      let slotAssignment: "named" | "manual" = "named";
      if (!binding.engine.isUndefined(slotAssignmentValue.value)) {
        const converted = binding.engine.toString(
          binding.realm,
          slotAssignmentValue.value,
        );
        if (converted.type === "throw") {
          return converted;
        }
        if (converted.value !== "named" && converted.value !== "manual") {
          return binding.typeError(
            "ShadowRootInit.slotAssignment must be named or manual",
          );
        }
        slotAssignment = converted.value;
      }
      const registryValue = binding.engine.get(
        binding.realm,
        init,
        "customElementRegistry",
      );
      if (registryValue.type === "throw") {
        return registryValue;
      }
      let customElementRegistry: CustomElementRegistry | null | undefined;
      if (!binding.engine.isUndefined(registryValue.value)) {
        if (binding.engine.isNull(registryValue.value)) {
          customElementRegistry = null;
        } else {
          customElementRegistry = binding.customElementRegistryFor(
            registryValue.value,
          );
          if (customElementRegistry === null) {
            return thrown(
              binding.engine.createTypeError(
                binding.realm,
                "customElementRegistry must be a CustomElementRegistry or null",
              ),
            );
          }
        }
      }
      return binding.domOperationResult(() =>
        normal(
          binding.wrap(
            element.attachShadow({
              mode: shadowMode,
              delegatesFocus,
              serializable,
              clonable,
              slotAssignment,
              ...(customElementRegistry === undefined
                ? {}
                : { customElementRegistry }),
            }),
          ),
        ),
      );
    },
  );
  for (const name of ["prefix", "localName", "tagName"] as const) {
    binding.attribute(binding.elementPrototype, name, (thisValue) => {
      const element = binding.element(thisValue);
      return element === null
        ? binding.typeError("Invalid Element receiver")
        : binding.primitive(element[name]);
    });
  }
  binding.attribute(binding.elementPrototype, "namespaceURI", (thisValue) => {
    const element = binding.element(thisValue);
    return element === null
      ? binding.typeError("Invalid Element receiver")
      : binding.primitive(element.namespaceURI);
  });
  binding.attribute(binding.elementPrototype, "attributes", (thisValue) => {
    const element = binding.element(thisValue);
    return element === null
      ? binding.typeError("Invalid Element receiver")
      : normal(binding.wrap(element.attributes));
  });
  binding.attribute(binding.elementPrototype, "children", (thisValue) => {
    const element = binding.element(thisValue);
    return element === null
      ? binding.typeError("Invalid Element receiver")
      : normal(binding.wrap(element.children));
  });
  for (const name of ["firstElementChild", "lastElementChild"] as const) {
    binding.attribute(binding.elementPrototype, name, (thisValue) => {
      const element = binding.element(thisValue);
      return element === null
        ? binding.typeError("Invalid Element receiver")
        : binding.platformValue(element[name]);
    });
  }
  binding.attribute(
    binding.elementPrototype,
    "childElementCount",
    (thisValue) => {
      const element = binding.element(thisValue);
      return element === null
        ? binding.typeError("Invalid Element receiver")
        : binding.primitive(element.childElementCount);
    },
  );
  for (const name of [
    "previousElementSibling",
    "nextElementSibling",
  ] as const) {
    binding.attribute(binding.elementPrototype, name, (thisValue) => {
      const element = binding.element(thisValue);
      return element === null
        ? binding.typeError("Invalid Element receiver")
        : binding.platformValue(element[name]);
    });
  }
  binding.attribute(
    binding.elementPrototype,
    "id",
    (thisValue) => {
      const element = binding.element(thisValue);
      return element === null
        ? binding.typeError("Invalid Element receiver")
        : binding.primitive(element.id);
    },
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const value = binding.stringArgument(argumentsList, 0, "id");
      if (value.type === "throw") {
        return value;
      }
      element.id = value.value;
      return binding.undefined();
    },
  );
  binding.attribute(
    binding.elementPrototype,
    "className",
    (thisValue) => {
      const element = binding.element(thisValue);
      return element === null
        ? binding.typeError("Invalid Element receiver")
        : binding.primitive(element.className);
    },
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const value = binding.stringArgument(argumentsList, 0, "className");
      if (value.type === "throw") {
        return value;
      }
      element.className = value.value;
      return binding.undefined();
    },
  );
  binding.attribute(
    binding.elementPrototype,
    "classList",
    (thisValue) => {
      const element = binding.element(thisValue);
      return element === null
        ? binding.typeError("Invalid Element receiver")
        : normal(binding.wrap(element.classList));
    },
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const value = binding.stringArgument(argumentsList, 0, "classList");
      if (value.type === "throw") {
        return value;
      }
      element.classList.value = value.value;
      return binding.undefined();
    },
  );
  binding.attribute(
    binding.elementPrototype,
    "innerHTML",
    (thisValue) => {
      const element = binding.element(thisValue);
      return element === null
        ? binding.typeError("Invalid Element receiver")
        : binding.domOperationResult(() =>
            binding.primitive(element.innerHTML),
          );
    },
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const value = binding.legacyNullToEmptyStringArgument(
        argumentsList,
        0,
        "innerHTML",
      );
      if (value.type === "throw") {
        return value;
      }
      return binding.domOperationResult(() => {
        element.innerHTML = value.value;
        return binding.undefined();
      });
    },
  );
  binding.method(
    binding.elementPrototype,
    "getHTML",
    0,
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const options = getHTMLOptions(binding, argumentsList[0]);
      return options.type === "throw"
        ? options
        : binding.domOperationResult(() =>
            binding.primitive(element.getHTML(options.value)),
          );
    },
  );
  binding.attribute(
    binding.elementPrototype,
    "outerHTML",
    (thisValue) => {
      const element = binding.element(thisValue);
      return element === null
        ? binding.typeError("Invalid Element receiver")
        : binding.domOperationResult(() =>
            binding.primitive(element.outerHTML),
          );
    },
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const value = binding.legacyNullToEmptyStringArgument(
        argumentsList,
        0,
        "outerHTML",
      );
      if (value.type === "throw") {
        return value;
      }
      return binding.domOperationResult(() => {
        element.outerHTML = value.value;
        return binding.undefined();
      });
    },
  );
  binding.method(
    binding.elementPrototype,
    "insertAdjacentHTML",
    2,
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const position = binding.stringArgument(
        argumentsList,
        0,
        "insertAdjacentHTML",
      );
      if (position.type === "throw") {
        return position;
      }
      const text = binding.stringArgument(
        argumentsList,
        1,
        "insertAdjacentHTML",
      );
      if (text.type === "throw") {
        return text;
      }
      return binding.domOperationResult(() => {
        element.insertAdjacentHTML(position.value, text.value);
        return binding.undefined();
      });
    },
  );
  binding.method(
    binding.elementPrototype,
    "insertAdjacentElement",
    2,
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const position = binding.stringArgument(
        argumentsList,
        0,
        "insertAdjacentElement",
      );
      if (position.type === "throw") {
        return position;
      }
      const insertedValue = argumentsList[1];
      const inserted =
        insertedValue === undefined ? null : binding.element(insertedValue);
      if (inserted === null) {
        return binding.typeError("insertAdjacentElement requires an Element");
      }
      return binding.domOperationResult(() =>
        binding.platformValue(
          element.insertAdjacentElement(position.value, inserted),
        ),
      );
    },
  );
  binding.method(
    binding.elementPrototype,
    "insertAdjacentText",
    2,
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const position = binding.stringArgument(
        argumentsList,
        0,
        "insertAdjacentText",
      );
      if (position.type === "throw") {
        return position;
      }
      const data = binding.stringArgument(
        argumentsList,
        1,
        "insertAdjacentText",
      );
      if (data.type === "throw") {
        return data;
      }
      return binding.domOperationResult(() => {
        element.insertAdjacentText(position.value, data.value);
        return binding.undefined();
      });
    },
  );
  binding.method(
    binding.elementPrototype,
    "getAttribute",
    1,
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const name = binding.stringArgument(argumentsList, 0, "getAttribute");
      return name.type === "throw"
        ? name
        : binding.primitive(element.getAttribute(name.value));
    },
  );
  binding.method(
    binding.elementPrototype,
    "getAttributeNode",
    1,
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const name = binding.stringArgument(argumentsList, 0, "getAttributeNode");
      return name.type === "throw"
        ? name
        : binding.platformValue(element.getAttributeNode(name.value));
    },
  );
  binding.method(
    binding.elementPrototype,
    "getAttributeNames",
    0,
    (thisValue) => {
      const element = binding.element(thisValue);
      return element === null
        ? binding.typeError("Invalid Element receiver")
        : normal(
            binding.engine.createArray(
              binding.realm,
              element
                .getAttributeNames()
                .map((name) => binding.engine.fromPrimitive(name)),
            ),
          );
    },
  );
  for (const name of [
    "getAttributeNS",
    "getAttributeNodeNS",
    "hasAttributeNS",
  ] as const) {
    binding.method(
      binding.elementPrototype,
      name,
      2,
      (thisValue, argumentsList) => {
        const element = binding.element(thisValue);
        if (element === null) {
          return binding.typeError("Invalid Element receiver");
        }
        const namespace = binding.nullableStringArgument(
          argumentsList,
          0,
          name,
        );
        if (namespace.type === "throw") {
          return namespace;
        }
        const localName = binding.stringArgument(argumentsList, 1, name);
        if (localName.type === "throw") {
          return localName;
        }
        if (name === "getAttributeNodeNS") {
          return binding.platformValue(
            element.getAttributeNodeNS(namespace.value, localName.value),
          );
        }
        return binding.primitive(
          name === "getAttributeNS"
            ? element.getAttributeNS(namespace.value, localName.value)
            : element.hasAttributeNS(namespace.value, localName.value),
        );
      },
    );
  }
  binding.method(
    binding.elementPrototype,
    "setAttribute",
    2,
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const name = binding.stringArgument(argumentsList, 0, "setAttribute");
      if (name.type === "throw") {
        return name;
      }
      const value = binding.stringArgument(argumentsList, 1, "setAttribute");
      if (value.type === "throw") {
        return value;
      }
      return binding.domOperationResult(() => {
        element.setAttribute(name.value, value.value);
        return binding.undefined();
      });
    },
  );
  binding.method(
    binding.elementPrototype,
    "setAttributeNS",
    3,
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const namespace = binding.nullableStringArgument(
        argumentsList,
        0,
        "setAttributeNS",
      );
      if (namespace.type === "throw") {
        return namespace;
      }
      const qualifiedName = binding.stringArgument(
        argumentsList,
        1,
        "setAttributeNS",
      );
      if (qualifiedName.type === "throw") {
        return qualifiedName;
      }
      const value = binding.stringArgument(argumentsList, 2, "setAttributeNS");
      if (value.type === "throw") {
        return value;
      }
      return binding.domOperationResult(() => {
        element.setAttributeNS(
          namespace.value,
          qualifiedName.value,
          value.value,
        );
        return binding.undefined();
      });
    },
  );
  binding.method(
    binding.elementPrototype,
    "removeAttribute",
    1,
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const name = binding.stringArgument(argumentsList, 0, "removeAttribute");
      if (name.type === "throw") {
        return name;
      }
      element.removeAttribute(name.value);
      return binding.undefined();
    },
  );
  binding.method(
    binding.elementPrototype,
    "removeAttributeNS",
    2,
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const namespace = binding.nullableStringArgument(
        argumentsList,
        0,
        "removeAttributeNS",
      );
      if (namespace.type === "throw") {
        return namespace;
      }
      const localName = binding.stringArgument(
        argumentsList,
        1,
        "removeAttributeNS",
      );
      if (localName.type === "throw") {
        return localName;
      }
      element.removeAttributeNS(namespace.value, localName.value);
      return binding.undefined();
    },
  );
  for (const name of [
    "setAttributeNode",
    "setAttributeNodeNS",
    "removeAttributeNode",
  ] as const) {
    binding.method(
      binding.elementPrototype,
      name,
      1,
      (thisValue, argumentsList) => {
        const element = binding.element(thisValue);
        const argument = argumentsList[0];
        const attribute =
          argument === undefined ? null : binding.attr(argument);
        if (element === null) {
          return binding.typeError("Invalid Element receiver");
        }
        if (attribute === null) {
          return binding.typeError(`${name} requires an Attr argument`);
        }
        return binding.domOperationResult(() =>
          binding.platformValue(element[name](attribute)),
        );
      },
    );
  }
  binding.method(
    binding.elementPrototype,
    "hasAttribute",
    1,
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const name = binding.stringArgument(argumentsList, 0, "hasAttribute");
      return name.type === "throw"
        ? name
        : binding.primitive(element.hasAttribute(name.value));
    },
  );
  binding.method(binding.elementPrototype, "hasAttributes", 0, (thisValue) => {
    const element = binding.element(thisValue);
    return element === null
      ? binding.typeError("Invalid Element receiver")
      : binding.primitive(element.hasAttributes());
  });
  binding.method(
    binding.elementPrototype,
    "toggleAttribute",
    1,
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const name = binding.stringArgument(argumentsList, 0, "toggleAttribute");
      if (name.type === "throw") {
        return name;
      }
      const force = argumentsList[1];
      return binding.domOperationResult(() =>
        binding.primitive(
          force === undefined || binding.engine.isUndefined(force)
            ? element.toggleAttribute(name.value)
            : element.toggleAttribute(
                name.value,
                binding.engine.toBoolean(force),
              ),
        ),
      );
    },
  );
  binding.method(
    binding.elementPrototype,
    "querySelector",
    1,
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const selectors = binding.stringArgument(
        argumentsList,
        0,
        "querySelector",
      );
      return selectors.type === "throw"
        ? selectors
        : binding.domOperationResult(() =>
            binding.platformValue(element.querySelector(selectors.value)),
          );
    },
  );
  binding.method(
    binding.elementPrototype,
    "querySelectorAll",
    1,
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const selectors = binding.stringArgument(
        argumentsList,
        0,
        "querySelectorAll",
      );
      return selectors.type === "throw"
        ? selectors
        : binding.domOperationResult(() =>
            normal(binding.wrap(element.querySelectorAll(selectors.value))),
          );
    },
  );
  for (const name of ["matches", "closest"] as const) {
    binding.method(
      binding.elementPrototype,
      name,
      1,
      (thisValue, argumentsList) => {
        const element = binding.element(thisValue);
        if (element === null) {
          return binding.typeError("Invalid Element receiver");
        }
        const selectors = binding.stringArgument(argumentsList, 0, name);
        if (selectors.type === "throw") {
          return selectors;
        }
        return binding.domOperationResult(() =>
          name === "matches"
            ? binding.primitive(element.matches(selectors.value))
            : binding.platformValue(element.closest(selectors.value)),
        );
      },
    );
  }
  binding.method(
    binding.elementPrototype,
    "getElementsByTagName",
    1,
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const qualifiedName = binding.stringArgument(
        argumentsList,
        0,
        "getElementsByTagName",
      );
      return qualifiedName.type === "throw"
        ? qualifiedName
        : normal(
            binding.wrap(element.getElementsByTagName(qualifiedName.value)),
          );
    },
  );
  binding.method(
    binding.elementPrototype,
    "getElementsByTagNameNS",
    2,
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const namespace = binding.nullableStringArgument(
        argumentsList,
        0,
        "getElementsByTagNameNS",
      );
      if (namespace.type === "throw") {
        return namespace;
      }
      const localName = binding.stringArgument(
        argumentsList,
        1,
        "getElementsByTagNameNS",
      );
      return localName.type === "throw"
        ? localName
        : normal(
            binding.wrap(
              element.getElementsByTagNameNS(namespace.value, localName.value),
            ),
          );
    },
  );
  binding.method(
    binding.elementPrototype,
    "getElementsByClassName",
    1,
    (thisValue, argumentsList) => {
      const element = binding.element(thisValue);
      if (element === null) {
        return binding.typeError("Invalid Element receiver");
      }
      const classNames = binding.stringArgument(
        argumentsList,
        0,
        "getElementsByClassName",
      );
      return classNames.type === "throw"
        ? classNames
        : normal(
            binding.wrap(element.getElementsByClassName(classNames.value)),
          );
    },
  );
  for (const [name, unsafe] of [
    ["setHTML", false],
    ["setHTMLUnsafe", true],
    ["appendHTML", false],
    ["appendHTMLUnsafe", true],
    ["prependHTML", false],
    ["prependHTMLUnsafe", true],
    ["beforeHTML", false],
    ["beforeHTMLUnsafe", true],
    ["afterHTML", false],
    ["afterHTMLUnsafe", true],
    ["replaceWithHTML", false],
    ["replaceWithHTMLUnsafe", true],
  ] as const) {
    binding.method(
      binding.elementPrototype,
      name,
      1,
      (thisValue, argumentsList) => {
        const element = binding.element(thisValue);
        if (element === null) {
          return binding.typeError("Invalid Element receiver");
        }
        const sink =
          name.startsWith("before") ||
          name.startsWith("after") ||
          name.startsWith("replaceWith")
            ? `Node ${name}`
            : `Element ${name}`;
        const options = binding.htmlParsingOptions(
          argumentsList[1],
          unsafe,
          sink,
        );
        if (options.type === "throw") {
          return options;
        }
        const html = binding.trustedHTMLArgument(
          argumentsList,
          0,
          name,
          sink,
          options.value.requiresTrustedHTML,
        );
        if (html.type === "throw") {
          return html;
        }
        return binding.domOperationResult(() => {
          element[name](html.value, options.value.options);
          return binding.undefined();
        });
      },
    );
  }
  for (const [name, operation, unsafe] of [
    ["streamHTML", "replace", false],
    ["streamHTMLUnsafe", "replace", true],
    ["streamAppendHTML", "append", false],
    ["streamAppendHTMLUnsafe", "append", true],
    ["streamPrependHTML", "prepend", false],
    ["streamPrependHTMLUnsafe", "prepend", true],
    ["streamBeforeHTML", "before", false],
    ["streamBeforeHTMLUnsafe", "before", true],
    ["streamAfterHTML", "after", false],
    ["streamAfterHTMLUnsafe", "after", true],
    ["streamReplaceWithHTML", "replace-with", false],
    ["streamReplaceWithHTMLUnsafe", "replace-with", true],
  ] as const) {
    binding.method(
      binding.elementPrototype,
      name,
      0,
      (thisValue, argumentsList) => {
        const element = binding.element(thisValue);
        if (element === null) {
          return binding.typeError("Invalid Element receiver");
        }
        const sink =
          name.startsWith("streamBefore") ||
          name.startsWith("streamAfter") ||
          name.startsWith("streamReplaceWith")
            ? `Node ${name}`
            : `Element ${name}`;
        const options = binding.htmlParsingOptions(
          argumentsList[0],
          unsafe,
          sink,
          unsafe,
        );
        return options.type === "throw"
          ? options
          : createRealmHTMLWritableStream(
              binding,
              element,
              operation,
              options.value.options,
              unsafe,
              sink,
              options.value.requiresTrustedHTML,
            );
      },
    );
  }
  binding.installParentNodeMutationMembers(
    binding.elementPrototype,
    (value) => binding.element(value),
    "Element",
  );
  binding.installChildNodeMutationMembers(
    binding.elementPrototype,
    (value) => binding.element(value),
    "Element",
  );
}

export function installDocumentMembers(binding: DOMRealmBindingContext): void {
  binding.method(binding.documentPrototype, "getSelection", 0, (thisValue) => {
    const document = binding.document(thisValue);
    return document === null
      ? binding.typeError("Invalid Document receiver")
      : binding.platformValue(document.getSelection());
  });
  binding.attribute(binding.documentPrototype, "styleSheets", (thisValue) => {
    const document = binding.document(thisValue);
    return document === null
      ? binding.typeError("Invalid Document receiver")
      : normal(binding.wrap(document.styleSheets));
  });
  installAdoptedStyleSheetsAttribute(
    binding,
    binding.documentPrototype,
    (value) => binding.document(value),
  );
  binding.attribute(
    binding.documentPrototype,
    "customElementRegistry",
    (thisValue) => {
      const document = binding.document(thisValue);
      return document === null
        ? binding.typeError("Invalid Document receiver")
        : normal(binding.customElementRegistryObjectForNode(document));
    },
  );
  binding.attribute(binding.documentPrototype, "activeElement", (thisValue) => {
    const document = binding.document(thisValue);
    return document === null
      ? binding.typeError("Invalid Document receiver")
      : binding.platformValue(document.activeElement);
  });
  for (const name of ["elementFromPoint", "elementsFromPoint"] as const) {
    binding.method(
      binding.documentPrototype,
      name,
      2,
      (thisValue, argumentsList) => {
        const document = binding.document(thisValue);
        if (document === null) {
          return binding.typeError(`Invalid Document receiver for ${name}`);
        }
        if (argumentsList.length < 2) {
          return binding.typeError(`${name} requires 2 argument(s)`);
        }
        const coordinates: number[] = [];
        for (const value of argumentsList.slice(0, 2)) {
          const converted = binding.engine.toNumber(binding.realm, value);
          if (converted.type === "throw") {
            return converted;
          }
          if (!Number.isFinite(converted.value)) {
            return binding.typeError(`${name} requires finite coordinates`);
          }
          coordinates.push(converted.value);
        }
        const [x = 0, y = 0] = coordinates;
        if (name === "elementFromPoint") {
          return binding.platformValue(document.elementFromPoint(x, y));
        }
        return normal(
          binding.engine.createArray(
            binding.realm,
            document
              .elementsFromPoint(x, y)
              .map((element) => binding.wrap(element)),
          ),
        );
      },
    );
  }
  binding.attribute(
    binding.documentPrototype,
    "implementation",
    (thisValue) => {
      const document = binding.document(thisValue);
      return document === null
        ? binding.typeError("Invalid Document receiver")
        : normal(binding.wrap(document.implementation));
    },
  );
  binding.attribute(binding.documentPrototype, "defaultView", (thisValue) => {
    const document = binding.document(thisValue);
    return document === null
      ? binding.typeError("Invalid Document receiver")
      : binding.platformValue(document.defaultView);
  });
  binding.attribute(binding.documentPrototype, "currentScript", (thisValue) => {
    const document = binding.document(thisValue);
    return document === null
      ? binding.typeError("Invalid Document receiver")
      : binding.platformValue(document.currentScript);
  });
  binding.attribute(binding.documentPrototype, "head", (thisValue) => {
    const document = binding.document(thisValue);
    return document === null
      ? binding.typeError("Invalid Document receiver")
      : binding.platformValue(document.head);
  });
  binding.attribute(
    binding.documentPrototype,
    "body",
    (thisValue) => {
      const document = binding.document(thisValue);
      return document === null
        ? binding.typeError("Invalid Document receiver")
        : binding.platformValue(document.body);
    },
    (thisValue, argumentsList) => {
      const document = binding.document(thisValue);
      if (document === null) {
        return binding.typeError("Invalid Document receiver");
      }
      const value = argumentsList[0];
      const body =
        value !== undefined && binding.engine.isNull(value)
          ? null
          : value === undefined
            ? null
            : binding.element(value);
      if (
        body === null &&
        (value === undefined || !binding.engine.isNull(value))
      ) {
        return binding.typeError("The value is not an Element or null");
      }
      return binding.domOperationResult(() => {
        document.body = body;
        return binding.undefined();
      });
    },
  );
  for (const name of ["doctype", "documentElement", "rootElement"] as const) {
    binding.attribute(binding.documentPrototype, name, (thisValue) => {
      const document = binding.document(thisValue);
      return document === null
        ? binding.typeError("Invalid Document receiver")
        : binding.platformValue(document[name]);
    });
  }
  for (const name of [
    "forms",
    "images",
    "links",
    "scripts",
    "embeds",
    "plugins",
  ] as const) {
    binding.attribute(binding.documentPrototype, name, (thisValue) => {
      const document = binding.document(thisValue);
      return document === null
        ? binding.typeError("Invalid Document receiver")
        : binding.platformValue(document[name]);
    });
  }
  binding.attribute(binding.documentPrototype, "location", (thisValue) => {
    const document = binding.document(thisValue);
    if (document === null) {
      return binding.typeError("Invalid Document receiver");
    }
    const location = document.location;
    const object =
      location === null
        ? undefined
        : LOCATION_OBJECTS.get(binding.engine)?.get(location);
    return object === undefined ? binding.primitive(null) : normal(object);
  });
  binding.attribute(
    binding.documentPrototype,
    "title",
    (thisValue) => {
      const document = binding.document(thisValue);
      return document === null
        ? binding.typeError("Invalid Document receiver")
        : binding.primitive(document.title);
    },
    (thisValue, argumentsList) => {
      const document = binding.document(thisValue);
      if (document === null) {
        return binding.typeError("Invalid Document receiver");
      }
      const value = binding.stringArgument(argumentsList, 0, "title");
      if (value.type === "throw") {
        return value;
      }
      document.title = value.value;
      return binding.undefined();
    },
  );
  binding.attribute(
    binding.documentPrototype,
    "dir",
    (thisValue) => {
      const document = binding.document(thisValue);
      return document === null
        ? binding.typeError("Invalid Document receiver")
        : binding.primitive(document.dir);
    },
    (thisValue, argumentsList) => {
      const document = binding.document(thisValue);
      if (document === null) {
        return binding.typeError("Invalid Document receiver");
      }
      const value = binding.stringArgument(argumentsList, 0, "dir");
      if (value.type === "throw") {
        return value;
      }
      document.dir = value.value;
      return binding.undefined();
    },
  );
  for (const name of [
    "URL",
    "documentURI",
    "compatMode",
    "characterSet",
    "charset",
    "inputEncoding",
    "contentType",
    "readyState",
  ] as const) {
    binding.attribute(binding.documentPrototype, name, (thisValue) => {
      const document = binding.document(thisValue);
      return document === null
        ? binding.typeError("Invalid Document receiver")
        : binding.primitive(document[name]);
    });
  }
  binding.method(
    binding.documentPrototype,
    "open",
    0,
    (thisValue, argumentsList) => {
      const document = binding.document(thisValue);
      if (document === null) {
        return binding.typeError("Invalid Document receiver");
      }
      const converted: string[] = [];
      for (const value of argumentsList.slice(0, 2)) {
        const result = binding.context.string(value);
        if (result.type === "throw") {
          return result;
        }
        converted.push(result.value);
      }
      return binding.domOperationResult(() =>
        normal(binding.wrap(document.open(...converted))),
      );
    },
  );
  binding.method(binding.documentPrototype, "close", 0, (thisValue) => {
    const document = binding.document(thisValue);
    if (document === null) {
      return binding.typeError("Invalid Document receiver");
    }
    return binding.domOperationResult(() => {
      document.close();
      return binding.undefined();
    });
  });
  for (const name of ["write", "writeln"] as const) {
    binding.method(
      binding.documentPrototype,
      name,
      0,
      (thisValue, argumentsList) => {
        const document = binding.document(thisValue);
        if (document === null) {
          return binding.typeError("Invalid Document receiver");
        }
        const converted: string[] = [];
        for (const value of argumentsList) {
          const result = binding.context.string(value);
          if (result.type === "throw") {
            return result;
          }
          converted.push(result.value);
        }
        return binding.domOperationResult(() => {
          document[name](...converted);
          return binding.undefined();
        });
      },
    );
  }
  binding.method(
    binding.documentPrototype,
    "querySelector",
    1,
    (thisValue, argumentsList) => {
      const document = binding.document(thisValue);
      if (document === null) {
        return binding.typeError("Invalid Document receiver");
      }
      const selectors = binding.stringArgument(
        argumentsList,
        0,
        "querySelector",
      );
      return selectors.type === "throw"
        ? selectors
        : binding.domOperationResult(() =>
            binding.platformValue(document.querySelector(selectors.value)),
          );
    },
  );
  binding.method(
    binding.documentPrototype,
    "querySelectorAll",
    1,
    (thisValue, argumentsList) => {
      const document = binding.document(thisValue);
      if (document === null) {
        return binding.typeError("Invalid Document receiver");
      }
      const selectors = binding.stringArgument(
        argumentsList,
        0,
        "querySelectorAll",
      );
      return selectors.type === "throw"
        ? selectors
        : binding.domOperationResult(() =>
            normal(binding.wrap(document.querySelectorAll(selectors.value))),
          );
    },
  );
  binding.method(
    binding.documentPrototype,
    "getElementById",
    1,
    (thisValue, argumentsList) => {
      const document = binding.document(thisValue);
      if (document === null) {
        return binding.typeError("Invalid Document receiver");
      }
      const id = binding.stringArgument(argumentsList, 0, "getElementById");
      return id.type === "throw"
        ? id
        : binding.platformValue(document.getElementById(id.value));
    },
  );
  binding.method(
    binding.documentPrototype,
    "importNode",
    1,
    (thisValue, argumentsList) => {
      const document = binding.document(thisValue);
      if (document === null) {
        return binding.typeError("Invalid Document receiver");
      }
      const nodeValue = argumentsList[0];
      const node = nodeValue === undefined ? null : binding.node(nodeValue);
      if (node === null) {
        return binding.typeError("importNode requires a Node");
      }

      const optionsValue = argumentsList[1];
      let options:
        | boolean
        | {
            selfOnly: boolean;
            customElementRegistry?: CustomElementRegistry | null;
          } = false;
      if (
        optionsValue !== undefined &&
        !binding.engine.isUndefined(optionsValue)
      ) {
        const object = binding.engine.asObject(optionsValue);
        if (object === null && !binding.engine.isNull(optionsValue)) {
          options = binding.engine.toBoolean(optionsValue);
        } else {
          let selfOnly = false;
          let customElementRegistry: CustomElementRegistry | null | undefined;
          if (object !== null) {
            const registryValue = binding.engine.get(
              binding.realm,
              object,
              "customElementRegistry",
            );
            if (registryValue.type === "throw") {
              return registryValue;
            }
            if (!binding.engine.isUndefined(registryValue.value)) {
              if (binding.engine.isNull(registryValue.value)) {
                return binding.typeError(
                  "customElementRegistry must be a CustomElementRegistry",
                );
              } else {
                customElementRegistry = binding.customElementRegistryFor(
                  registryValue.value,
                );
                if (customElementRegistry === null) {
                  return binding.typeError(
                    "customElementRegistry must be a CustomElementRegistry or null",
                  );
                }
              }
            }
            const selfOnlyValue = binding.engine.get(
              binding.realm,
              object,
              "selfOnly",
            );
            if (selfOnlyValue.type === "throw") {
              return selfOnlyValue;
            }
            if (!binding.engine.isUndefined(selfOnlyValue.value)) {
              selfOnly = binding.engine.toBoolean(selfOnlyValue.value);
            }
          }
          options = {
            selfOnly,
            ...(customElementRegistry === undefined
              ? {}
              : { customElementRegistry }),
          };
        }
      }

      return binding.domOperationResult(() =>
        binding.platformValue(document.importNode(node, options)),
      );
    },
  );
  binding.method(
    binding.documentPrototype,
    "adoptNode",
    1,
    (thisValue, argumentsList) => {
      const document = binding.document(thisValue);
      if (document === null) {
        return binding.typeError("Invalid Document receiver");
      }
      const nodeValue = argumentsList[0];
      const node = nodeValue === undefined ? null : binding.node(nodeValue);
      if (node === null) {
        return binding.typeError("adoptNode requires a Node");
      }
      return binding.domOperationResult(() =>
        binding.platformValue(document.adoptNode(node)),
      );
    },
  );
  binding.method(
    binding.documentPrototype,
    "getElementsByTagName",
    1,
    (thisValue, argumentsList) => {
      const document = binding.document(thisValue);
      if (document === null) {
        return binding.typeError("Invalid Document receiver");
      }
      const qualifiedName = binding.stringArgument(
        argumentsList,
        0,
        "getElementsByTagName",
      );
      return qualifiedName.type === "throw"
        ? qualifiedName
        : normal(
            binding.wrap(document.getElementsByTagName(qualifiedName.value)),
          );
    },
  );
  binding.method(
    binding.documentPrototype,
    "getElementsByTagNameNS",
    2,
    (thisValue, argumentsList) => {
      const document = binding.document(thisValue);
      if (document === null) {
        return binding.typeError("Invalid Document receiver");
      }
      const namespace = binding.nullableStringArgument(
        argumentsList,
        0,
        "getElementsByTagNameNS",
      );
      if (namespace.type === "throw") {
        return namespace;
      }
      const localName = binding.stringArgument(
        argumentsList,
        1,
        "getElementsByTagNameNS",
      );
      return localName.type === "throw"
        ? localName
        : normal(
            binding.wrap(
              document.getElementsByTagNameNS(namespace.value, localName.value),
            ),
          );
    },
  );
  binding.method(
    binding.documentPrototype,
    "getElementsByClassName",
    1,
    (thisValue, argumentsList) => {
      const document = binding.document(thisValue);
      if (document === null) {
        return binding.typeError("Invalid Document receiver");
      }
      const classNames = binding.stringArgument(
        argumentsList,
        0,
        "getElementsByClassName",
      );
      return classNames.type === "throw"
        ? classNames
        : normal(
            binding.wrap(document.getElementsByClassName(classNames.value)),
          );
    },
  );
  binding.method(
    binding.documentPrototype,
    "getElementsByName",
    1,
    (thisValue, argumentsList) => {
      const document = binding.document(thisValue);
      if (document === null) {
        return binding.typeError("Invalid Document receiver");
      }
      const elementName = binding.stringArgument(
        argumentsList,
        0,
        "getElementsByName",
      );
      return elementName.type === "throw"
        ? elementName
        : normal(binding.wrap(document.getElementsByName(elementName.value)));
    },
  );
  binding.method(
    binding.documentPrototype,
    "createElement",
    1,
    (thisValue, argumentsList) => {
      const document = binding.document(thisValue);
      if (document === null) {
        return binding.typeError("Invalid Document receiver");
      }
      const localName = binding.stringArgument(
        argumentsList,
        0,
        "createElement",
      );
      if (localName.type === "throw") {
        return localName;
      }
      const options = elementCreationOptions(binding, argumentsList[1]);
      return options.type === "throw"
        ? options
        : binding.domOperationResult(() =>
            normal(
              binding.wrap(
                document.createElement(localName.value, options.value),
              ),
            ),
          );
    },
  );
  binding.method(
    binding.documentPrototype,
    "createElementNS",
    2,
    (thisValue, argumentsList) => {
      const document = binding.document(thisValue);
      if (document === null) {
        return binding.typeError("Invalid Document receiver");
      }
      const namespace = binding.nullableStringArgument(
        argumentsList,
        0,
        "createElementNS",
      );
      if (namespace.type === "throw") {
        return namespace;
      }
      const qualifiedName = binding.stringArgument(
        argumentsList,
        1,
        "createElementNS",
      );
      if (qualifiedName.type === "throw") {
        return qualifiedName;
      }
      const options = elementCreationOptions(binding, argumentsList[2]);
      return options.type === "throw"
        ? options
        : binding.domOperationResult(() =>
            normal(
              binding.wrap(
                document.createElementNS(
                  namespace.value,
                  qualifiedName.value,
                  options.value,
                ),
              ),
            ),
          );
    },
  );
  binding.method(
    binding.documentPrototype,
    "createAttributeNS",
    2,
    (thisValue, argumentsList) => {
      const document = binding.document(thisValue);
      if (document === null) {
        return binding.typeError("Invalid Document receiver");
      }
      const namespace = binding.nullableStringArgument(
        argumentsList,
        0,
        "createAttributeNS",
      );
      if (namespace.type === "throw") {
        return namespace;
      }
      const qualifiedName = binding.stringArgument(
        argumentsList,
        1,
        "createAttributeNS",
      );
      if (qualifiedName.type === "throw") {
        return qualifiedName;
      }
      return binding.domOperationResult(() =>
        normal(
          binding.wrap(
            document.createAttributeNS(namespace.value, qualifiedName.value),
          ),
        ),
      );
    },
  );
  binding.method(
    binding.documentPrototype,
    "createAttribute",
    1,
    (thisValue, argumentsList) => {
      const document = binding.document(thisValue);
      if (document === null) {
        return binding.typeError("Invalid Document receiver");
      }
      const localName = binding.stringArgument(
        argumentsList,
        0,
        "createAttribute",
      );
      if (localName.type === "throw") {
        return localName;
      }
      return binding.domOperationResult(() =>
        normal(binding.wrap(document.createAttribute(localName.value))),
      );
    },
  );
  for (const name of [
    "createTextNode",
    "createComment",
    "createCDATASection",
  ] as const) {
    binding.method(
      binding.documentPrototype,
      name,
      1,
      (thisValue, argumentsList) => {
        const document = binding.document(thisValue);
        if (document === null) {
          return binding.typeError("Invalid Document receiver");
        }
        const data = binding.stringArgument(argumentsList, 0, name);
        return data.type === "throw"
          ? data
          : binding.domOperationResult(() =>
              normal(binding.wrap(document[name](data.value))),
            );
      },
    );
  }
  binding.method(
    binding.documentPrototype,
    "createProcessingInstruction",
    2,
    (thisValue, argumentsList) => {
      const document = binding.document(thisValue);
      if (document === null) {
        return binding.typeError("Invalid Document receiver");
      }
      const target = binding.stringArgument(
        argumentsList,
        0,
        "createProcessingInstruction",
      );
      if (target.type === "throw") {
        return target;
      }
      const data = binding.stringArgument(
        argumentsList,
        1,
        "createProcessingInstruction",
      );
      return data.type === "throw"
        ? data
        : binding.domOperationResult(() =>
            normal(
              binding.wrap(
                document.createProcessingInstruction(target.value, data.value),
              ),
            ),
          );
    },
  );
  binding.method(
    binding.documentPrototype,
    "createDocumentFragment",
    0,
    (thisValue) => {
      const document = binding.document(thisValue);
      return document === null
        ? binding.typeError("Invalid Document receiver")
        : normal(binding.wrap(document.createDocumentFragment()));
    },
  );
  binding.method(
    binding.documentPrototype,
    "createEvent",
    1,
    (thisValue, argumentsList) => {
      const document = binding.document(thisValue);
      if (document === null) {
        return binding.typeError("Invalid Document receiver");
      }
      const interfaceName = binding.stringArgument(
        argumentsList,
        0,
        "createEvent",
      );
      return interfaceName.type === "throw"
        ? interfaceName
        : binding.domOperationResult(() =>
            normal(binding.wrap(document.createEvent(interfaceName.value))),
          );
    },
  );
  binding.method(binding.documentPrototype, "createRange", 0, (thisValue) => {
    const document = binding.document(thisValue);
    return document === null
      ? binding.typeError("Invalid Document receiver")
      : normal(binding.wrap(document.createRange()));
  });
  binding.method(
    binding.documentPrototype,
    "createNodeIterator",
    1,
    (thisValue, argumentsList) =>
      binding.createTraversal(thisValue, argumentsList, "iterator"),
  );
  binding.method(
    binding.documentPrototype,
    "createTreeWalker",
    1,
    (thisValue, argumentsList) =>
      binding.createTraversal(thisValue, argumentsList, "walker"),
  );
  binding.installParentNodeMutationMembers(
    binding.documentPrototype,
    (value) => binding.document(value),
    "Document",
  );
}

function elementCreationOptions(
  binding: DOMRealmBindingContext,
  value: EngineValue | undefined,
): EngineResult<{
  readonly is?: string;
  readonly customElementRegistry?: CustomElementRegistry | null;
}> {
  if (value === undefined || binding.engine.isUndefined(value)) {
    return normal({});
  }
  const options = binding.engine.asObject(value);
  if (options === null) {
    const converted = binding.engine.toString(binding.realm, value);
    return converted.type === "throw" ? converted : normal({});
  }
  const isValue = binding.engine.get(binding.realm, options, "is");
  if (isValue.type === "throw") {
    return isValue;
  }
  let is: string | undefined;
  if (!binding.engine.isUndefined(isValue.value)) {
    const converted = binding.engine.toString(binding.realm, isValue.value);
    if (converted.type === "throw") {
      return converted;
    }
    is = converted.value;
  }
  const registryValue = binding.engine.get(
    binding.realm,
    options,
    "customElementRegistry",
  );
  if (registryValue.type === "throw") {
    return registryValue;
  }
  if (binding.engine.isUndefined(registryValue.value)) {
    return normal(is === undefined ? {} : { is });
  }
  if (binding.engine.isNull(registryValue.value)) {
    return normal(
      is === undefined
        ? { customElementRegistry: null }
        : { is, customElementRegistry: null },
    );
  }
  const customElementRegistry = binding.customElementRegistryFor(
    registryValue.value,
  );
  if (customElementRegistry === null) {
    return thrown(
      binding.engine.createTypeError(
        binding.realm,
        "customElementRegistry must be a CustomElementRegistry or null",
      ),
    );
  }
  return normal(
    is === undefined
      ? { customElementRegistry }
      : { is, customElementRegistry },
  );
}

export function installDocumentFragmentMembers(
  binding: DOMRealmBindingContext,
): void {
  binding.attribute(
    binding.shadowRootPrototype,
    "customElementRegistry",
    (thisValue) => {
      const shadowRoot = binding.shadowRoot(thisValue);
      return shadowRoot === null
        ? binding.typeError("Invalid ShadowRoot receiver")
        : normal(binding.customElementRegistryObjectForNode(shadowRoot));
    },
  );
  binding.attribute(
    binding.shadowRootPrototype,
    "activeElement",
    (thisValue) => {
      const shadowRoot = binding.shadowRoot(thisValue);
      return shadowRoot === null
        ? binding.typeError("Invalid ShadowRoot receiver")
        : binding.platformValue(shadowRoot.activeElement);
    },
  );
  binding.attribute(
    binding.shadowRootPrototype,
    "delegatesFocus",
    (thisValue) => {
      const shadowRoot = binding.shadowRoot(thisValue);
      return shadowRoot === null
        ? binding.typeError("Invalid ShadowRoot receiver")
        : binding.primitive(shadowRoot.delegatesFocus);
    },
  );
  binding.attribute(binding.shadowRootPrototype, "clonable", (thisValue) => {
    const shadowRoot = binding.shadowRoot(thisValue);
    return shadowRoot === null
      ? binding.typeError("Invalid ShadowRoot receiver")
      : binding.primitive(shadowRoot.clonable);
  });
  binding.attribute(
    binding.shadowRootPrototype,
    "serializable",
    (thisValue) => {
      const shadowRoot = binding.shadowRoot(thisValue);
      return shadowRoot === null
        ? binding.typeError("Invalid ShadowRoot receiver")
        : binding.primitive(shadowRoot.serializable);
    },
  );
  binding.attribute(
    binding.shadowRootPrototype,
    "slotAssignment",
    (thisValue) => {
      const shadowRoot = binding.shadowRoot(thisValue);
      return shadowRoot === null
        ? binding.typeError("Invalid ShadowRoot receiver")
        : binding.primitive(shadowRoot.slotAssignment);
    },
  );
  binding.attribute(binding.shadowRootPrototype, "mode", (thisValue) => {
    const shadowRoot = binding.shadowRoot(thisValue);
    return shadowRoot === null
      ? binding.typeError("Invalid ShadowRoot receiver")
      : binding.primitive(shadowRoot.mode);
  });
  binding.attribute(binding.shadowRootPrototype, "styleSheets", (thisValue) => {
    const shadowRoot = binding.shadowRoot(thisValue);
    return shadowRoot === null
      ? binding.typeError("Invalid ShadowRoot receiver")
      : normal(binding.wrap(shadowRoot.styleSheets));
  });
  installAdoptedStyleSheetsAttribute(
    binding,
    binding.shadowRootPrototype,
    (value) => binding.shadowRoot(value),
  );
  binding.attribute(binding.shadowRootPrototype, "host", (thisValue) => {
    const shadowRoot = binding.shadowRoot(thisValue);
    return shadowRoot === null
      ? binding.typeError("Invalid ShadowRoot receiver")
      : normal(binding.wrap(shadowRoot.host));
  });
  binding.attribute(
    binding.shadowRootPrototype,
    "innerHTML",
    (thisValue) => {
      const shadowRoot = binding.shadowRoot(thisValue);
      return shadowRoot === null
        ? binding.typeError("Invalid ShadowRoot receiver")
        : binding.primitive(shadowRoot.innerHTML);
    },
    (thisValue, argumentsList) => {
      const shadowRoot = binding.shadowRoot(thisValue);
      if (shadowRoot === null) {
        return binding.typeError("Invalid ShadowRoot receiver");
      }
      const value = binding.stringArgument(argumentsList, 0, "innerHTML");
      if (value.type === "throw") {
        return value;
      }
      return binding.domOperationResult(() => {
        shadowRoot.innerHTML = value.value;
        return binding.undefined();
      });
    },
  );
  binding.method(
    binding.shadowRootPrototype,
    "getHTML",
    0,
    (thisValue, argumentsList) => {
      const shadowRoot = binding.shadowRoot(thisValue);
      if (shadowRoot === null) {
        return binding.typeError("Invalid ShadowRoot receiver");
      }
      const options = getHTMLOptions(binding, argumentsList[0]);
      return options.type === "throw"
        ? options
        : binding.domOperationResult(() =>
            binding.primitive(shadowRoot.getHTML(options.value)),
          );
    },
  );
  for (const [name, unsafe] of [
    ["setHTML", false],
    ["setHTMLUnsafe", true],
    ["appendHTML", false],
    ["appendHTMLUnsafe", true],
    ["prependHTML", false],
    ["prependHTMLUnsafe", true],
  ] as const) {
    binding.method(
      binding.shadowRootPrototype,
      name,
      1,
      (thisValue, argumentsList) => {
        const shadowRoot = binding.shadowRoot(thisValue);
        if (shadowRoot === null) {
          return binding.typeError("Invalid ShadowRoot receiver");
        }
        const sink =
          name.startsWith("before") ||
          name.startsWith("after") ||
          name.startsWith("replaceWith")
            ? `Node ${name}`
            : `ShadowRoot ${name}`;
        const options = binding.htmlParsingOptions(
          argumentsList[1],
          unsafe,
          sink,
        );
        if (options.type === "throw") {
          return options;
        }
        const html = binding.trustedHTMLArgument(
          argumentsList,
          0,
          name,
          sink,
          options.value.requiresTrustedHTML,
        );
        if (html.type === "throw") {
          return html;
        }
        return binding.domOperationResult(() => {
          shadowRoot[name](html.value, options.value.options);
          return binding.undefined();
        });
      },
    );
  }
  for (const [name, operation, unsafe] of [
    ["streamHTML", "replace", false],
    ["streamHTMLUnsafe", "replace", true],
    ["streamAppendHTML", "append", false],
    ["streamAppendHTMLUnsafe", "append", true],
    ["streamPrependHTML", "prepend", false],
    ["streamPrependHTMLUnsafe", "prepend", true],
  ] as const) {
    binding.method(
      binding.shadowRootPrototype,
      name,
      0,
      (thisValue, argumentsList) => {
        const shadowRoot = binding.shadowRoot(thisValue);
        if (shadowRoot === null) {
          return binding.typeError("Invalid ShadowRoot receiver");
        }
        const options = binding.htmlParsingOptions(
          argumentsList[0],
          unsafe,
          `ShadowRoot ${name}`,
          unsafe,
        );
        return options.type === "throw"
          ? options
          : createRealmHTMLWritableStream(
              binding,
              shadowRoot,
              operation,
              options.value.options,
              unsafe,
              `ShadowRoot ${name}`,
              options.value.requiresTrustedHTML,
            );
      },
    );
  }
  binding.attribute(
    binding.documentFragmentPrototype,
    "children",
    (thisValue) => {
      const fragment = binding.documentFragment(thisValue);
      return fragment === null
        ? binding.typeError("Invalid DocumentFragment receiver")
        : normal(binding.wrap(fragment.children));
    },
  );
  for (const name of ["firstElementChild", "lastElementChild"] as const) {
    binding.attribute(binding.documentFragmentPrototype, name, (thisValue) => {
      const fragment = binding.documentFragment(thisValue);
      return fragment === null
        ? binding.typeError("Invalid DocumentFragment receiver")
        : binding.platformValue(fragment[name]);
    });
  }
  binding.attribute(
    binding.documentFragmentPrototype,
    "childElementCount",
    (thisValue) => {
      const fragment = binding.documentFragment(thisValue);
      return fragment === null
        ? binding.typeError("Invalid DocumentFragment receiver")
        : binding.primitive(fragment.childElementCount);
    },
  );
  binding.method(
    binding.documentFragmentPrototype,
    "getElementById",
    1,
    (thisValue, argumentsList) => {
      const fragment = binding.documentFragment(thisValue);
      if (fragment === null) {
        return binding.typeError("Invalid DocumentFragment receiver");
      }
      const id = binding.stringArgument(argumentsList, 0, "getElementById");
      return id.type === "throw"
        ? id
        : binding.platformValue(fragment.getElementById(id.value));
    },
  );
  binding.method(
    binding.documentFragmentPrototype,
    "querySelector",
    1,
    (thisValue, argumentsList) => {
      const fragment = binding.documentFragment(thisValue);
      if (fragment === null) {
        return binding.typeError("Invalid DocumentFragment receiver");
      }
      const selectors = binding.stringArgument(
        argumentsList,
        0,
        "querySelector",
      );
      return selectors.type === "throw"
        ? selectors
        : binding.domOperationResult(() =>
            binding.platformValue(fragment.querySelector(selectors.value)),
          );
    },
  );
  binding.method(
    binding.documentFragmentPrototype,
    "querySelectorAll",
    1,
    (thisValue, argumentsList) => {
      const fragment = binding.documentFragment(thisValue);
      if (fragment === null) {
        return binding.typeError("Invalid DocumentFragment receiver");
      }
      const selectors = binding.stringArgument(
        argumentsList,
        0,
        "querySelectorAll",
      );
      return selectors.type === "throw"
        ? selectors
        : binding.domOperationResult(() =>
            normal(binding.wrap(fragment.querySelectorAll(selectors.value))),
          );
    },
  );
  binding.installParentNodeMutationMembers(
    binding.documentFragmentPrototype,
    (value) => binding.documentFragment(value),
    "DocumentFragment",
  );
}

export function installDocumentTypeMembers(
  binding: DOMRealmBindingContext,
): void {
  for (const name of ["name", "publicId", "systemId"] as const) {
    binding.attribute(binding.documentTypePrototype, name, (thisValue) => {
      const documentType = binding.documentType(thisValue);
      return documentType === null
        ? binding.typeError("Invalid DocumentType receiver")
        : binding.primitive(documentType[name]);
    });
  }
  binding.installChildNodeMutationMembers(
    binding.documentTypePrototype,
    (value) => binding.documentType(value),
    "DocumentType",
  );
  binding.interfaceTag(binding.documentTypePrototype, "DocumentType");
}

export function installDOMImplementationMembers(
  binding: DOMRealmBindingContext,
): void {
  binding.method(
    binding.domImplementationPrototype,
    "hasFeature",
    0,
    (thisValue) => {
      const implementation = binding.domImplementation(thisValue);
      return implementation === null
        ? binding.typeError("Invalid DOMImplementation receiver")
        : binding.primitive(implementation.hasFeature());
    },
  );
  binding.method(
    binding.domImplementationPrototype,
    "createDocumentType",
    3,
    (thisValue, argumentsList) => {
      const implementation = binding.domImplementation(thisValue);
      if (implementation === null) {
        return binding.typeError("Invalid DOMImplementation receiver");
      }
      const values: string[] = [];
      for (const [index, name] of [
        "qualifiedName",
        "publicId",
        "systemId",
      ].entries()) {
        const value = binding.stringArgument(
          argumentsList,
          index,
          `createDocumentType ${name}`,
        );
        if (value.type === "throw") {
          return value;
        }
        values.push(value.value);
      }
      return binding.domOperationResult(() =>
        normal(
          binding.wrap(
            implementation.createDocumentType(
              values[0] ?? "",
              values[1] ?? "",
              values[2] ?? "",
            ),
          ),
        ),
      );
    },
  );
  binding.method(
    binding.domImplementationPrototype,
    "createDocument",
    2,
    (thisValue, argumentsList) => {
      const implementation = binding.domImplementation(thisValue);
      if (implementation === null) {
        return binding.typeError("Invalid DOMImplementation receiver");
      }
      const namespace = binding.nullableStringArgument(
        argumentsList,
        0,
        "createDocument",
      );
      if (namespace.type === "throw") {
        return namespace;
      }
      const qualifiedNameValue = argumentsList[1];
      if (qualifiedNameValue === undefined) {
        return binding.typeError("createDocument requires 2 argument(s)");
      }
      const qualifiedName = binding.engine.isNull(qualifiedNameValue)
        ? normal("")
        : binding.engine.toString(binding.realm, qualifiedNameValue);
      if (qualifiedName.type === "throw") {
        return qualifiedName;
      }
      const doctypeValue = argumentsList[2];
      let doctype: DocumentType | null = null;
      if (
        doctypeValue !== undefined &&
        !binding.engine.isUndefined(doctypeValue) &&
        !binding.engine.isNull(doctypeValue)
      ) {
        const interfaceObject = binding.interfaceObject(doctypeValue);
        if (!(interfaceObject instanceof DocumentType)) {
          return binding.typeError("doctype must be a DocumentType");
        }
        doctype = interfaceObject;
      }
      return binding.domOperationResult(() =>
        normal(
          binding.wrap(
            implementation.createDocument(
              namespace.value,
              qualifiedName.value,
              doctype,
            ),
          ),
        ),
      );
    },
  );
  binding.method(
    binding.domImplementationPrototype,
    "createHTMLDocument",
    0,
    (thisValue, argumentsList) => {
      const implementation = binding.domImplementation(thisValue);
      if (implementation === null) {
        return binding.typeError("Invalid DOMImplementation receiver");
      }
      if (
        argumentsList[0] === undefined ||
        binding.engine.isUndefined(argumentsList[0])
      ) {
        return normal(binding.wrap(implementation.createHTMLDocument()));
      }
      const title = binding.engine.toString(binding.realm, argumentsList[0]);
      return title.type === "throw"
        ? title
        : normal(binding.wrap(implementation.createHTMLDocument(title.value)));
    },
  );
}
