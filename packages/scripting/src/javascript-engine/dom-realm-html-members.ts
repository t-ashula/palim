import type {
  Element,
  HTMLAnchorElement,
  HTMLAreaElement,
  HTMLReflectedIDLAttributeBinding,
  HTMLReflectedIDLAttributeValue,
} from "@palim/core";
import {
  foreignAnchorRelList,
  getHTMLReflectedIDLAttributeValue,
  HTML_REFLECTED_IDL_ATTRIBUTE_BINDINGS,
  HTMLBaseElement,
  HTMLBodyElement,
  HTMLButtonElement,
  HTMLEmbedElement,
  HTMLFieldSetElement,
  HTMLFormElement,
  HTMLIFrameElement,
  HTMLImageElement,
  HTMLInputElement,
  HTMLLabelElement,
  HTMLObjectElement,
  HTMLOutputElement,
  HTMLScriptElement,
  HTMLSelectElement,
  HTMLSlotElement,
  HTMLStyleElement,
  HTMLTextAreaElement,
  setHTMLReflectedIDLAttributeValue,
  Text,
  ValidityState,
  WINDOW_EVENT_HANDLER_NAMES,
} from "@palim/core";

import type { EngineObject, EngineResult, EngineValue } from "./adapter.js";
import { normal } from "./adapter.js";
import type { DOMRealmBindingContext } from "./dom-realm-binding-context.js";

const BODY_WINDOW_EVENT_HANDLER_NAMES = [
  ...WINDOW_EVENT_HANDLER_NAMES,
  "blur",
  "error",
  "focus",
  "load",
  "resize",
  "scroll",
] as const;

const STYLE_EVENT_HANDLER_NAMES = ["error", "load"] as const;

export function installForeignAnchorMembers(
  binding: DOMRealmBindingContext,
): void {
  binding.attribute(binding.foreignAnchorPrototype, "relList", (thisValue) => {
    const element = binding.foreignAnchorElement(thisValue);
    if (element === null) {
      return binding.typeError("Invalid foreign anchor receiver");
    }
    return normal(binding.wrap(foreignAnchorRelList(element)));
  });
}

export function installHTMLElementMembers(
  binding: DOMRealmBindingContext,
): void {
  binding.method(binding.htmlElementPrototype, "click", 0, (thisValue) => {
    const element = binding.htmlElement(thisValue);
    if (element === null) {
      return binding.typeError("Invalid HTMLElement receiver");
    }
    return binding.domOperationResult(() => {
      element.click();
      return binding.undefined();
    });
  });
  binding.method(
    binding.htmlElementPrototype,
    "attachInternals",
    0,
    (thisValue) => {
      const element = binding.htmlElement(thisValue);
      return element === null
        ? binding.typeError("Invalid HTMLElement receiver")
        : binding.domOperationResult(() =>
            normal(binding.wrap(element.attachInternals())),
          );
    },
  );
  const stylePrototype =
    binding.htmlElementInterfacePrototype(HTMLStyleElement);
  for (const eventType of STYLE_EVENT_HANDLER_NAMES) {
    const property = `on${eventType}`;
    binding.attribute(
      stylePrototype,
      property,
      (thisValue) => {
        const element = binding.htmlElement(thisValue);
        return !(element instanceof HTMLStyleElement)
          ? binding.typeError(
              `Invalid HTMLStyleElement receiver for ${property}`,
            )
          : normal(binding.eventHandlerAttribute(element, eventType));
      },
      (thisValue, argumentsList) => {
        const element = binding.htmlElement(thisValue);
        if (!(element instanceof HTMLStyleElement)) {
          return binding.typeError(
            `Invalid HTMLStyleElement receiver for ${property}`,
          );
        }
        binding.setEventHandlerAttribute(
          element,
          eventType,
          argumentsList[0] ?? binding.engine.fromPrimitive(undefined),
        );
        return binding.undefined();
      },
    );
  }
  const bodyPrototype = binding.htmlElementInterfacePrototype(HTMLBodyElement);
  for (const eventType of BODY_WINDOW_EVENT_HANDLER_NAMES) {
    const property = `on${eventType}`;
    binding.attribute(
      bodyPrototype,
      property,
      (thisValue) => {
        const element = binding.htmlElement(thisValue);
        if (!(element instanceof HTMLBodyElement)) {
          return binding.typeError(
            `Invalid HTMLBodyElement receiver for ${property}`,
          );
        }
        return binding.primitive(null);
      },
      (thisValue, argumentsList) => {
        const element = binding.htmlElement(thisValue);
        if (!(element instanceof HTMLBodyElement)) {
          return binding.typeError(
            `Invalid HTMLBodyElement receiver for ${property}`,
          );
        }
        const window = element.ownerDocument?.defaultView;
        if (window === null || window === undefined) {
          return binding.undefined();
        }
        const receiver = binding.engine.asObject(thisValue);
        if (receiver === null) {
          return binding.typeError(
            `Invalid HTMLBodyElement receiver for ${property}`,
          );
        }
        const result = binding.engine.defineDataProperty(
          binding.realm,
          receiver,
          property,
          argumentsList[0] ?? binding.engine.fromPrimitive(undefined),
          { configurable: true, enumerable: true, writable: true },
        );
        return result.type === "throw"
          ? result
          : result.value
            ? binding.undefined()
            : binding.typeError(`Cannot set HTMLBodyElement.${property}`);
      },
    );
  }
  binding.attribute(
    binding.htmlElementPrototype,
    "title",
    (thisValue) => {
      const element = binding.htmlElement(thisValue);
      return element === null
        ? binding.typeError("Invalid HTMLElement receiver")
        : binding.primitive(element.title);
    },
    (thisValue, argumentsList) => {
      const element = binding.htmlElement(thisValue);
      if (element === null) {
        return binding.typeError("Invalid HTMLElement receiver");
      }
      const value = binding.stringArgument(argumentsList, 0, "title");
      if (value.type === "throw") {
        return value;
      }
      element.title = value.value;
      return binding.undefined();
    },
  );
  binding.attribute(
    binding.htmlElementPrototype,
    "slot",
    (thisValue) => {
      const element = binding.htmlElement(thisValue);
      return element === null
        ? binding.typeError("Invalid HTMLElement receiver")
        : binding.primitive(element.slot);
    },
    (thisValue, argumentsList) => {
      const element = binding.htmlElement(thisValue);
      if (element === null) {
        return binding.typeError("Invalid HTMLElement receiver");
      }
      const value = binding.stringArgument(argumentsList, 0, "slot");
      if (value.type === "throw") {
        return value;
      }
      element.slot = value.value;
      return binding.undefined();
    },
  );
  for (const name of ["lang", "accessKey", "dir"] as const) {
    binding.attribute(
      binding.htmlElementPrototype,
      name,
      (thisValue) => {
        const element = binding.htmlElement(thisValue);
        return element === null
          ? binding.typeError("Invalid HTMLElement receiver")
          : binding.primitive(element[name]);
      },
      (thisValue, argumentsList) => {
        const element = binding.htmlElement(thisValue);
        if (element === null) {
          return binding.typeError("Invalid HTMLElement receiver");
        }
        const value = binding.stringArgument(argumentsList, 0, name);
        if (value.type === "throw") {
          return value;
        }
        element[name] = value.value;
        return binding.undefined();
      },
    );
  }
  for (const name of [
    "translate",
    "inert",
    "draggable",
    "spellcheck",
  ] as const) {
    binding.attribute(
      binding.htmlElementPrototype,
      name,
      (thisValue) => {
        const element = binding.htmlElement(thisValue);
        return element === null
          ? binding.typeError("Invalid HTMLElement receiver")
          : binding.primitive(element[name]);
      },
      (thisValue, argumentsList) => {
        const element = binding.htmlElement(thisValue);
        if (element === null) {
          return binding.typeError("Invalid HTMLElement receiver");
        }
        const value = argumentsList[0];
        element[name] =
          value === undefined ? false : binding.engine.toBoolean(value);
        return binding.undefined();
      },
    );
  }
  binding.attribute(
    binding.htmlElementPrototype,
    "hidden",
    (thisValue) => {
      const element = binding.htmlElement(thisValue);
      return element === null
        ? binding.typeError("Invalid HTMLElement receiver")
        : binding.primitive(element.hidden);
    },
    (thisValue, argumentsList) => {
      const element = binding.htmlElement(thisValue);
      if (element === null) {
        return binding.typeError("Invalid HTMLElement receiver");
      }
      const value = argumentsList[0];
      if (
        value === undefined ||
        binding.engine.isUndefined(value) ||
        binding.engine.isNull(value)
      ) {
        element.hidden = null;
        return binding.undefined();
      }
      const stringValue = binding.engine.asString(value);
      element.hidden = stringValue ?? binding.engine.toBoolean(value);
      return binding.undefined();
    },
  );
  binding.attribute(
    binding.htmlElementPrototype,
    "accessKeyLabel",
    (thisValue) => {
      const element = binding.htmlElement(thisValue);
      return element === null
        ? binding.typeError("Invalid HTMLElement receiver")
        : binding.primitive(element.accessKeyLabel);
    },
  );
  binding.attribute(
    binding.htmlElementPrototype,
    "autofocus",
    (thisValue) => {
      const element = binding.htmlElement(thisValue);
      return element === null
        ? binding.typeError("Invalid HTMLElement receiver")
        : binding.primitive(element.autofocus);
    },
    (thisValue, argumentsList) => {
      const element = binding.htmlElement(thisValue);
      if (element === null) {
        return binding.typeError("Invalid HTMLElement receiver");
      }
      element.autofocus = binding.engine.toBoolean(
        argumentsList[0] ?? binding.engine.fromPrimitive(undefined),
      );
      return binding.undefined();
    },
  );
  binding.attribute(
    binding.htmlElementPrototype,
    "tabIndex",
    (thisValue) => {
      const element = binding.htmlElement(thisValue);
      return element === null
        ? binding.typeError("Invalid HTMLElement receiver")
        : binding.primitive(element.tabIndex);
    },
    (thisValue, argumentsList) => {
      const element = binding.htmlElement(thisValue);
      if (element === null) {
        return binding.typeError("Invalid HTMLElement receiver");
      }
      const value = binding.longArgument(argumentsList, 0, "tabIndex");
      if (value.type === "throw") {
        return value;
      }
      element.tabIndex = value.value;
      return binding.undefined();
    },
  );
  for (const name of ["focus", "blur"] as const) {
    binding.method(binding.htmlElementPrototype, name, 0, (thisValue) => {
      const element = binding.htmlElement(thisValue);
      if (element === null) {
        return binding.typeError("Invalid HTMLElement receiver");
      }
      element[name]();
      return binding.undefined();
    });
  }
  binding.attribute(binding.htmlElementPrototype, "dataset", (thisValue) => {
    const element = binding.htmlElement(thisValue);
    return element === null
      ? binding.typeError("Invalid HTMLElement receiver")
      : normal(binding.wrap(element.dataset));
  });
  binding.attribute(
    binding.htmlElementPrototype,
    "style",
    (thisValue) => {
      const element = binding.htmlElement(thisValue);
      return element === null
        ? binding.typeError("Invalid HTMLElement receiver")
        : normal(binding.wrap(element.style));
    },
    (thisValue, argumentsList) => {
      const element = binding.htmlElement(thisValue);
      if (element === null) {
        return binding.typeError("Invalid HTMLElement receiver");
      }
      const argument = argumentsList[0];
      if (argument !== undefined && binding.engine.isNull(argument)) {
        element.style = "";
        return binding.undefined();
      }
      const value = binding.stringArgument(argumentsList, 0, "style");
      if (value.type === "throw") {
        return value;
      }
      element.style = value.value;
      return binding.undefined();
    },
  );
  for (const name of ["offsetWidth", "offsetHeight"] as const) {
    binding.attribute(binding.htmlElementPrototype, name, (thisValue) => {
      const element = binding.htmlElement(thisValue);
      return element === null
        ? binding.typeError("Invalid HTMLElement receiver")
        : binding.primitive(element[name]);
    });
  }
  binding.attribute(
    binding.htmlElementPrototype,
    "innerText",
    (thisValue) => {
      const element = binding.htmlElement(thisValue);
      return element === null
        ? binding.typeError("Invalid HTMLElement receiver")
        : binding.primitive(element.innerText);
    },
    (thisValue, argumentsList) => {
      const element = binding.htmlElement(thisValue);
      if (element === null) {
        return binding.typeError("Invalid HTMLElement receiver");
      }
      const argument = argumentsList[0];
      if (argument !== undefined && binding.engine.isNull(argument)) {
        element.innerText = "";
        return binding.undefined();
      }
      const value = binding.stringArgument(argumentsList, 0, "innerText");
      if (value.type === "throw") {
        return value;
      }
      element.innerText = value.value;
      return binding.undefined();
    },
  );
  binding.attribute(
    binding.htmlElementPrototype,
    "outerText",
    (thisValue) => {
      const element = binding.htmlElement(thisValue);
      return element === null
        ? binding.typeError("Invalid HTMLElement receiver")
        : binding.primitive(element.outerText);
    },
    (thisValue, argumentsList) => {
      const element = binding.htmlElement(thisValue);
      if (element === null) {
        return binding.typeError("Invalid HTMLElement receiver");
      }
      const value = binding.stringArgument(argumentsList, 0, "outerText");
      if (value.type === "throw") {
        return value;
      }
      return binding.domOperationResult(() => {
        element.outerText = value.value;
        return binding.undefined();
      });
    },
  );
}

export function installHTMLStyleElementMembers(
  binding: DOMRealmBindingContext,
): void {
  const prototype = binding.htmlElementInterfacePrototype(HTMLStyleElement);
  binding.attribute(prototype, "sheet", (thisValue) => {
    const element = binding.htmlElement(thisValue);
    return !(element instanceof HTMLStyleElement)
      ? binding.typeError("Invalid HTMLStyleElement receiver")
      : binding.platformValue(element.sheet);
  });
}

export function installElementInternalsMembers(
  binding: DOMRealmBindingContext,
): void {
  const prototype = binding.elementInternalsPrototype;
  for (const name of ["form", "labels", "validity"] as const) {
    binding.attribute(prototype, name, (thisValue) => {
      const internals = binding.elementInternals(thisValue);
      return internals === null
        ? binding.typeError("Invalid ElementInternals receiver")
        : binding.domOperationResult(() =>
            binding.platformValue(internals[name]),
          );
    });
  }
  for (const name of ["willValidate", "validationMessage"] as const) {
    binding.attribute(prototype, name, (thisValue) => {
      const internals = binding.elementInternals(thisValue);
      return internals === null
        ? binding.typeError("Invalid ElementInternals receiver")
        : binding.domOperationResult(() => binding.primitive(internals[name]));
    });
  }
  binding.attribute(prototype, "shadowRoot", (thisValue) => {
    const internals = binding.elementInternals(thisValue);
    return internals === null
      ? binding.typeError("Invalid ElementInternals receiver")
      : binding.platformValue(internals.shadowRoot);
  });
  binding.method(prototype, "setFormValue", 1, (thisValue, argumentsList) => {
    const internals = binding.elementInternals(thisValue);
    if (internals === null) {
      return binding.typeError("Invalid ElementInternals receiver");
    }
    const valueArgument = argumentsList[0];
    if (valueArgument === undefined) {
      return binding.typeError("setFormValue requires a value");
    }
    const convert = (value: EngineValue): EngineResult<unknown> => {
      if (binding.engine.isNull(value) || binding.engine.isUndefined(value)) {
        return normal(null);
      }
      const interfaceObject = binding.interfaceObject(value);
      if (interfaceObject !== null) {
        return normal(interfaceObject);
      }
      return binding.stringArgument([value], 0, "setFormValue");
    };
    const value = convert(valueArgument);
    if (value.type === "throw") {
      return value;
    }
    const stateValue = argumentsList[1];
    const state = stateValue === undefined ? value : convert(stateValue);
    if (state.type === "throw") {
      return state;
    }
    return binding.domOperationResult(() => {
      internals.setFormValue(value.value, state.value);
      return binding.undefined();
    });
  });
  binding.method(prototype, "setValidity", 1, (thisValue, argumentsList) => {
    const internals = binding.elementInternals(thisValue);
    if (internals === null) {
      return binding.typeError("Invalid ElementInternals receiver");
    }
    const flagsValue = argumentsList[0];
    const flagsObject =
      flagsValue === undefined ? null : binding.engine.asObject(flagsValue);
    if (flagsObject === null) {
      return binding.typeError("setValidity requires a validity dictionary");
    }
    const flags: Record<string, boolean> = {};
    for (const name of [
      "valueMissing",
      "typeMismatch",
      "patternMismatch",
      "tooLong",
      "tooShort",
      "rangeUnderflow",
      "rangeOverflow",
      "stepMismatch",
      "badInput",
      "customError",
    ] as const) {
      const value = binding.engine.get(binding.realm, flagsObject, name);
      if (value.type === "throw") {
        return value;
      }
      flags[name] = binding.engine.toBoolean(value.value);
    }
    const message = binding.optionalStringArgument(argumentsList[1], "");
    if (message.type === "throw") {
      return message;
    }
    const anchorValue = argumentsList[2];
    const anchor =
      anchorValue === undefined || binding.engine.isNull(anchorValue)
        ? null
        : binding.htmlElement(anchorValue);
    if (
      anchorValue !== undefined &&
      !binding.engine.isNull(anchorValue) &&
      anchor === null
    ) {
      return binding.typeError("Validity anchor must be an HTMLElement");
    }
    if (argumentsList[1] === undefined && Object.values(flags).some(Boolean)) {
      return binding.typeError(
        "setValidity requires a validation message when a flag is true",
      );
    }
    return binding.domOperationResult(() => {
      internals.setValidity(flags, message.value, anchor);
      return binding.undefined();
    });
  });
  for (const name of ["checkValidity", "reportValidity"] as const) {
    binding.method(prototype, name, 0, (thisValue) => {
      const internals = binding.elementInternals(thisValue);
      return internals === null
        ? binding.typeError("Invalid ElementInternals receiver")
        : binding.domOperationResult(() =>
            binding.primitive(internals[name]()),
          );
    });
  }
  for (const name of [
    "valueMissing",
    "typeMismatch",
    "patternMismatch",
    "tooLong",
    "tooShort",
    "rangeUnderflow",
    "rangeOverflow",
    "stepMismatch",
    "badInput",
    "customError",
    "valid",
  ] as const) {
    binding.attribute(binding.validityStatePrototype, name, (thisValue) => {
      const validity = binding.interfaceObject(thisValue);
      return validity === null || !(validity instanceof ValidityState)
        ? binding.typeError("Invalid ValidityState receiver")
        : binding.primitive(validity[name]);
    });
  }
}

export function installDocumentNamedElementMembers(
  binding: DOMRealmBindingContext,
): void {
  for (const constructor of [
    HTMLEmbedElement,
    HTMLFormElement,
    HTMLIFrameElement,
    HTMLImageElement,
    HTMLObjectElement,
  ] as const) {
    const prototype = binding.htmlElementInterfacePrototype(constructor);
    const interfaceName = constructor.name;
    binding.attribute(
      prototype,
      "name",
      (thisValue) => {
        const element = binding.htmlElement(thisValue);
        return element === null || !(element instanceof constructor)
          ? binding.typeError(`Invalid ${interfaceName} receiver`)
          : binding.primitive(element.getAttribute("name") ?? "");
      },
      (thisValue, argumentsList) => {
        const element = binding.htmlElement(thisValue);
        if (element === null || !(element instanceof constructor)) {
          return binding.typeError(`Invalid ${interfaceName} receiver`);
        }
        const value = binding.stringArgument(argumentsList, 0, "name");
        if (value.type === "throw") {
          return value;
        }
        element.setAttribute("name", value.value);
        return binding.undefined();
      },
    );
  }
}

export function installFormElementMembers(
  binding: DOMRealmBindingContext,
): void {
  for (const constructor of [
    HTMLButtonElement,
    HTMLFieldSetElement,
    HTMLInputElement,
    HTMLObjectElement,
    HTMLOutputElement,
    HTMLSelectElement,
    HTMLTextAreaElement,
  ] as const) {
    const prototype = binding.htmlElementInterfacePrototype(constructor);
    binding.attribute(prototype, "form", (thisValue) => {
      const element = binding.htmlElement(thisValue);
      return !(element instanceof constructor)
        ? binding.typeError(`Invalid ${constructor.name} receiver for form`)
        : binding.platformValue(element.form);
    });
  }
  for (const constructor of [HTMLFormElement, HTMLFieldSetElement] as const) {
    const prototype = binding.htmlElementInterfacePrototype(constructor);
    binding.attribute(prototype, "elements", (thisValue) => {
      const element = binding.htmlElement(thisValue);
      return !(element instanceof constructor)
        ? binding.typeError(`Invalid ${constructor.name} receiver`)
        : binding.platformValue(element.elements);
    });
  }
  const formPrototype = binding.htmlElementInterfacePrototype(HTMLFormElement);
  for (const name of [
    "submit",
    "reset",
    "checkValidity",
    "reportValidity",
  ] as const) {
    binding.method(formPrototype, name, 0, (thisValue) => {
      const element = binding.htmlElement(thisValue);
      if (!(element instanceof HTMLFormElement)) {
        return binding.typeError("Invalid HTMLFormElement receiver");
      }
      return binding.domOperationResult(() => {
        const result = element[name]();
        return result === undefined
          ? binding.undefined()
          : binding.primitive(result);
      });
    });
  }
  const labelPrototype =
    binding.htmlElementInterfacePrototype(HTMLLabelElement);
  for (const name of ["control", "form"] as const) {
    binding.attribute(labelPrototype, name, (thisValue) => {
      const element = binding.htmlElement(thisValue);
      return !(element instanceof HTMLLabelElement)
        ? binding.typeError("Invalid HTMLLabelElement receiver")
        : binding.platformValue(element[name]);
    });
  }
}

export function installHTMLSlotElementMembers(
  binding: DOMRealmBindingContext,
): void {
  const prototype = binding.htmlElementInterfacePrototype(HTMLSlotElement);
  const receiver = (value: Parameters<typeof binding.htmlElement>[0]) => {
    const element = binding.htmlElement(value);
    return element instanceof HTMLSlotElement ? element : null;
  };
  binding.attribute(
    prototype,
    "name",
    (thisValue) => {
      const slot = receiver(thisValue);
      return slot === null
        ? binding.typeError("Invalid HTMLSlotElement receiver")
        : binding.primitive(slot.name);
    },
    (thisValue, argumentsList) => {
      const slot = receiver(thisValue);
      if (slot === null) {
        return binding.typeError("Invalid HTMLSlotElement receiver");
      }
      const value = binding.stringArgument(argumentsList, 0, "name");
      if (value.type === "throw") {
        return value;
      }
      slot.name = value.value;
      return binding.undefined();
    },
  );
  for (const name of ["assignedNodes", "assignedElements"] as const) {
    binding.method(prototype, name, 0, (thisValue, argumentsList) => {
      const slot = receiver(thisValue);
      if (slot === null) {
        return binding.typeError("Invalid HTMLSlotElement receiver");
      }
      let flatten = false;
      const optionsValue = argumentsList[0];
      if (
        optionsValue !== undefined &&
        !binding.engine.isUndefined(optionsValue) &&
        !binding.engine.isNull(optionsValue)
      ) {
        const options = binding.engine.asObject(optionsValue);
        if (options === null) {
          return binding.typeError("AssignedNodesOptions must be an object");
        }
        const value = binding.engine.get(binding.realm, options, "flatten");
        if (value.type === "throw") {
          return value;
        }
        flatten = binding.engine.toBoolean(value.value);
      }
      return normal(
        binding.engine.createArray(
          binding.realm,
          slot[name]({ flatten }).map((node) => binding.wrap(node)),
        ),
      );
    });
  }
  binding.method(prototype, "assign", 0, (thisValue, argumentsList) => {
    const slot = receiver(thisValue);
    if (slot === null) {
      return binding.typeError("Invalid HTMLSlotElement receiver");
    }
    const nodes: (Element | Text)[] = [];
    for (const value of argumentsList) {
      const element = binding.element(value);
      if (element !== null) {
        nodes.push(element);
        continue;
      }
      const node = binding.node(value);
      if (!(node instanceof Text)) {
        return binding.typeError(
          "HTMLSlotElement.assign arguments must be Element or Text objects",
        );
      }
      nodes.push(node);
    }
    slot.assign(...nodes);
    return binding.undefined();
  });
}

export function installHTMLScriptElementMembers(
  binding: DOMRealmBindingContext,
): void {
  const prototype = binding.htmlElementInterfacePrototype(HTMLScriptElement);
  const receiver = (value: Parameters<typeof binding.htmlElement>[0]) => {
    const element = binding.htmlElement(value);
    return element instanceof HTMLScriptElement ? element : null;
  };
  binding.attribute(
    prototype,
    "async",
    (thisValue) => {
      const script = receiver(thisValue);
      return script === null
        ? binding.typeError("Invalid HTMLScriptElement receiver")
        : binding.primitive(script.async);
    },
    (thisValue, argumentsList) => {
      const script = receiver(thisValue);
      if (script === null) {
        return binding.typeError("Invalid HTMLScriptElement receiver");
      }
      const value = argumentsList[0];
      script.async =
        value === undefined ? false : binding.engine.toBoolean(value);
      return binding.undefined();
    },
  );
  binding.attribute(
    prototype,
    "src",
    (thisValue) => {
      const script = receiver(thisValue);
      return script === null
        ? binding.typeError("Invalid HTMLScriptElement receiver")
        : binding.primitive(script.src);
    },
    (thisValue, argumentsList) => {
      const script = receiver(thisValue);
      if (script === null) {
        return binding.typeError("Invalid HTMLScriptElement receiver");
      }
      const value = binding.stringArgument(argumentsList, 0, "src");
      if (value.type === "throw") {
        return value;
      }
      script.src = value.value;
      return binding.undefined();
    },
  );
  binding.attribute(
    prototype,
    "text",
    (thisValue) => {
      const script = receiver(thisValue);
      return script === null
        ? binding.typeError("Invalid HTMLScriptElement receiver")
        : binding.primitive(script.text);
    },
    (thisValue, argumentsList) => {
      const script = receiver(thisValue);
      if (script === null) {
        return binding.typeError("Invalid HTMLScriptElement receiver");
      }
      const value = binding.stringArgument(argumentsList, 0, "text");
      if (value.type === "throw") {
        return value;
      }
      script.text = value.value;
      return binding.undefined();
    },
  );
}

export function installHTMLAnchorElementMembers(
  binding: DOMRealmBindingContext,
): void {
  binding.attribute(
    binding.htmlAnchorElementPrototype,
    "relList",
    (thisValue) => {
      const anchor = binding.htmlAnchorElement(thisValue);
      return anchor === null
        ? binding.typeError("Invalid HTMLAnchorElement receiver")
        : normal(binding.wrap(anchor.relList));
    },
  );
  installHTMLHyperlinkElementMembers(
    binding,
    binding.htmlAnchorElementPrototype,
    "HTMLAnchorElement",
    (value) => binding.htmlAnchorElement(value),
  );
}

export function installHTMLAreaElementMembers(
  binding: DOMRealmBindingContext,
): void {
  binding.attribute(
    binding.htmlAreaElementPrototype,
    "relList",
    (thisValue) => {
      const area = binding.htmlAreaElement(thisValue);
      return area === null
        ? binding.typeError("Invalid HTMLAreaElement receiver")
        : normal(binding.wrap(area.relList));
    },
  );
  installHTMLHyperlinkElementMembers(
    binding,
    binding.htmlAreaElementPrototype,
    "HTMLAreaElement",
    (value) => binding.htmlAreaElement(value),
  );
}

export function installHTMLBaseElementMembers(
  binding: DOMRealmBindingContext,
): void {
  const prototype = binding.htmlElementInterfacePrototype(HTMLBaseElement);
  const receiver = (value: EngineValue): HTMLBaseElement | null => {
    const element = binding.htmlElement(value);
    return element instanceof HTMLBaseElement ? element : null;
  };
  for (const name of ["href", "target"] as const) {
    binding.attribute(
      prototype,
      name,
      (thisValue) => {
        const element = receiver(thisValue);
        return element === null
          ? binding.typeError("Invalid HTMLBaseElement receiver")
          : binding.primitive(element[name]);
      },
      (thisValue, argumentsList) => {
        const element = receiver(thisValue);
        if (element === null) {
          return binding.typeError("Invalid HTMLBaseElement receiver");
        }
        const value = binding.stringArgument(argumentsList, 0, name);
        if (value.type === "throw") {
          return value;
        }
        element[name] = value.value;
        return binding.undefined();
      },
    );
  }
}

function installHTMLHyperlinkElementMembers(
  binding: DOMRealmBindingContext,
  prototype: EngineObject,
  interfaceName: "HTMLAnchorElement" | "HTMLAreaElement",
  receiver: (value: EngineValue) => HTMLAnchorElement | HTMLAreaElement | null,
): void {
  binding.attribute(
    prototype,
    "href",
    (thisValue) => {
      const element = receiver(thisValue);
      return element === null
        ? binding.typeError(`Invalid ${interfaceName} receiver`)
        : binding.primitive(element.href);
    },
    (thisValue, argumentsList) => {
      const element = receiver(thisValue);
      if (element === null) {
        return binding.typeError(`Invalid ${interfaceName} receiver`);
      }
      const value = binding.stringArgument(argumentsList, 0, "href");
      if (value.type === "throw") {
        return value;
      }
      element.href = value.value;
      return binding.undefined();
    },
  );
  binding.attribute(prototype, "origin", (thisValue) => {
    const element = receiver(thisValue);
    return element === null
      ? binding.typeError(`Invalid ${interfaceName} receiver`)
      : binding.primitive(element.origin);
  });
  for (const name of [
    "protocol",
    "username",
    "password",
    "host",
    "hostname",
    "port",
    "pathname",
    "search",
    "hash",
  ] as const) {
    binding.attribute(
      prototype,
      name,
      (thisValue) => {
        const element = receiver(thisValue);
        return element === null
          ? binding.typeError(`Invalid ${interfaceName} receiver`)
          : binding.primitive(element[name]);
      },
      (thisValue, argumentsList) => {
        const element = receiver(thisValue);
        if (element === null) {
          return binding.typeError(`Invalid ${interfaceName} receiver`);
        }
        const value = binding.stringArgument(argumentsList, 0, name);
        if (value.type === "throw") {
          return value;
        }
        element[name] = value.value;
        return binding.undefined();
      },
    );
  }
}

export function installHTMLReflectedIDLAttributeMembers(
  binding: DOMRealmBindingContext,
): void {
  for (const descriptor of HTML_REFLECTED_IDL_ATTRIBUTE_BINDINGS) {
    for (const name of descriptor.stringProperties ?? []) {
      installHTMLReflectedIDLAttribute(binding, descriptor, name, (values) =>
        binding.stringArgument(values, 0, name),
      );
    }
    for (const name of descriptor.nullableStringProperties ?? []) {
      installHTMLReflectedIDLAttribute(binding, descriptor, name, (values) =>
        binding.nullableStringArgument(values, 0, name),
      );
    }
    for (const name of descriptor.booleanProperties ?? []) {
      installHTMLReflectedIDLAttribute(binding, descriptor, name, (values) =>
        normal(
          binding.engine.toBoolean(
            values[0] ?? binding.engine.fromPrimitive(undefined),
          ),
        ),
      );
    }
    for (const name of descriptor.longProperties ?? []) {
      installHTMLReflectedIDLAttribute(binding, descriptor, name, (values) =>
        binding.longArgument(values, 0, name),
      );
    }
    for (const name of descriptor.unsignedLongProperties ?? []) {
      installHTMLReflectedIDLAttribute(binding, descriptor, name, (values) =>
        binding.unsignedLongArgument(values, 0, name),
      );
    }
    for (const name of descriptor.doubleProperties ?? []) {
      installHTMLReflectedIDLAttribute(binding, descriptor, name, (values) =>
        binding.engine.toNumber(
          binding.realm,
          values[0] ?? binding.engine.fromPrimitive(undefined),
        ),
      );
    }
  }
}

export function installHTMLTextControlMembers(
  binding: DOMRealmBindingContext,
): void {
  function install<T extends HTMLInputElement | HTMLTextAreaElement>(
    constructor: {
      readonly name: string;
      readonly prototype: object;
    },
    name: string,
    resolve: (value: EngineValue) => T | null,
    read: (element: T) => string,
    write: (element: T, value: string) => void,
  ): void {
    const prototype = binding.htmlElementInterfacePrototype(constructor);
    binding.attribute(
      prototype,
      name,
      (thisValue) => {
        const element = resolve(thisValue);
        return element === null
          ? binding.typeError(`Invalid ${constructor.name} receiver`)
          : binding.primitive(read(element));
      },
      (thisValue, args) => {
        const element = resolve(thisValue);
        if (element === null) {
          return binding.typeError(`Invalid ${constructor.name} receiver`);
        }
        const value = binding.stringArgument(args, 0, name);
        if (value.type === "throw") {
          return value;
        }
        write(element, value.value);
        return binding.undefined();
      },
    );
  }
  const input = (value: EngineValue): HTMLInputElement | null => {
    const element = binding.htmlElement(value);
    return element instanceof HTMLInputElement ? element : null;
  };
  install(
    HTMLInputElement,
    "type",
    input,
    (element) => element.type,
    (element, value) => {
      element.type = value;
    },
  );
  install(
    HTMLInputElement,
    "value",
    input,
    (element) => element.value,
    (element, value) => {
      element.value = value;
    },
  );
  install(
    HTMLTextAreaElement,
    "value",
    (value): HTMLTextAreaElement | null => {
      const element = binding.htmlElement(value);
      return element instanceof HTMLTextAreaElement ? element : null;
    },
    (element) => element.value,
    (element, value) => {
      element.value = value;
    },
  );
}

function installHTMLReflectedIDLAttribute(
  binding: DOMRealmBindingContext,
  descriptor: HTMLReflectedIDLAttributeBinding,
  name: string,
  convert: (
    values: readonly EngineValue[],
  ) => EngineResult<HTMLReflectedIDLAttributeValue>,
): void {
  const prototype = binding.htmlElementInterfacePrototype(
    descriptor.constructor,
  );
  const interfaceName = descriptor.constructor.name;
  binding.attribute(
    prototype,
    name,
    (thisValue) => {
      const element = binding.htmlElement(thisValue);
      if (element === null || !(element instanceof descriptor.constructor)) {
        return binding.typeError(
          `Invalid ${interfaceName} receiver for ${name}`,
        );
      }
      return binding.primitive(
        getHTMLReflectedIDLAttributeValue(descriptor, element, name),
      );
    },
    (thisValue, argumentsList) => {
      const element = binding.htmlElement(thisValue);
      if (element === null || !(element instanceof descriptor.constructor)) {
        return binding.typeError(
          `Invalid ${interfaceName} receiver for ${name}`,
        );
      }
      const converted = convert(argumentsList);
      if (converted.type === "throw") {
        return converted;
      }
      setHTMLReflectedIDLAttributeValue(
        descriptor,
        element,
        name,
        converted.value,
      );
      return binding.undefined();
    },
  );
}

export function installHTMLIFrameElementMembers(
  binding: DOMRealmBindingContext,
): void {
  for (const name of [
    "src",
    "srcdoc",
    "name",
    "allow",
    "width",
    "height",
    "referrerPolicy",
    "loading",
  ] as const) {
    binding.attribute(
      binding.htmlIFrameElementPrototype,
      name,
      (thisValue) => {
        const iframe = binding.htmlIFrameElement(thisValue);
        return iframe === null
          ? binding.typeError("Invalid HTMLIFrameElement receiver")
          : binding.primitive(iframe[name]);
      },
      (thisValue, argumentsList) => {
        const iframe = binding.htmlIFrameElement(thisValue);
        if (iframe === null) {
          return binding.typeError("Invalid HTMLIFrameElement receiver");
        }
        const value = binding.stringArgument(argumentsList, 0, name);
        if (value.type === "throw") {
          return value;
        }
        iframe[name] = value.value;
        return binding.undefined();
      },
    );
  }
  binding.attribute(
    binding.htmlIFrameElementPrototype,
    "sandbox",
    (thisValue) => {
      const iframe = binding.htmlIFrameElement(thisValue);
      return iframe === null
        ? binding.typeError("Invalid HTMLIFrameElement receiver")
        : normal(binding.wrap(iframe.sandbox));
    },
  );
  for (const name of ["contentDocument", "contentWindow"] as const) {
    binding.attribute(binding.htmlIFrameElementPrototype, name, (thisValue) => {
      const iframe = binding.htmlIFrameElement(thisValue);
      return iframe === null
        ? binding.typeError("Invalid HTMLIFrameElement receiver")
        : binding.platformValue(iframe[name]);
    });
  }
}

export function installHTMLLinkElementMembers(
  binding: DOMRealmBindingContext,
): void {
  binding.attribute(binding.htmlLinkElementPrototype, "sheet", (thisValue) => {
    const link = binding.htmlLinkElement(thisValue);
    return link === null
      ? binding.typeError("Invalid HTMLLinkElement receiver")
      : binding.platformValue(link.sheet);
  });
  for (const name of ["relList", "sizes"] as const) {
    binding.attribute(binding.htmlLinkElementPrototype, name, (thisValue) => {
      const link = binding.htmlLinkElement(thisValue);
      return link === null
        ? binding.typeError("Invalid HTMLLinkElement receiver")
        : normal(binding.wrap(link[name]));
    });
  }
  for (const eventType of STYLE_EVENT_HANDLER_NAMES) {
    const property = `on${eventType}`;
    binding.attribute(
      binding.htmlLinkElementPrototype,
      property,
      (thisValue) => {
        const link = binding.htmlLinkElement(thisValue);
        return link === null
          ? binding.typeError(
              `Invalid HTMLLinkElement receiver for ${property}`,
            )
          : normal(binding.eventHandlerAttribute(link, eventType));
      },
      (thisValue, argumentsList) => {
        const link = binding.htmlLinkElement(thisValue);
        if (link === null) {
          return binding.typeError(
            `Invalid HTMLLinkElement receiver for ${property}`,
          );
        }
        binding.setEventHandlerAttribute(
          link,
          eventType,
          argumentsList[0] ?? binding.engine.fromPrimitive(undefined),
        );
        return binding.undefined();
      },
    );
  }
}

export function installHTMLOutputElementMembers(
  binding: DOMRealmBindingContext,
): void {
  binding.attribute(
    binding.htmlOutputElementPrototype,
    "htmlFor",
    (thisValue) => {
      const output = binding.htmlOutputElement(thisValue);
      return output === null
        ? binding.typeError("Invalid HTMLOutputElement receiver")
        : normal(binding.wrap(output.htmlFor));
    },
  );
  for (const name of ["defaultValue", "value"] as const) {
    binding.attribute(
      binding.htmlOutputElementPrototype,
      name,
      (thisValue) => {
        const output = binding.htmlOutputElement(thisValue);
        return output === null
          ? binding.typeError("Invalid HTMLOutputElement receiver")
          : binding.primitive(output[name]);
      },
      (thisValue, argumentsList) => {
        const output = binding.htmlOutputElement(thisValue);
        if (output === null) {
          return binding.typeError("Invalid HTMLOutputElement receiver");
        }
        const value = binding.stringArgument(argumentsList, 0, name);
        if (value.type === "throw") {
          return value;
        }
        output[name] = value.value;
        return binding.undefined();
      },
    );
  }
}

export function installHTMLTableElementMembers(
  binding: DOMRealmBindingContext,
): void {
  for (const name of ["tBodies", "rows"] as const) {
    binding.attribute(binding.htmlTableElementPrototype, name, (thisValue) => {
      const table = binding.htmlTableElement(thisValue);
      return table === null
        ? binding.typeError(`Invalid HTMLTableElement receiver for ${name}`)
        : normal(binding.wrap(table[name]));
    });
  }
  binding.method(
    binding.htmlTableElementPrototype,
    "deleteRow",
    1,
    (thisValue, argumentsList) => {
      const table = binding.htmlTableElement(thisValue);
      if (table === null) {
        return binding.typeError("Invalid HTMLTableElement receiver");
      }
      const index = binding.longArgument(argumentsList, 0, "deleteRow");
      if (index.type === "throw") {
        return index;
      }
      return binding.domOperationResult(() => {
        table.deleteRow(index.value);
        return binding.undefined();
      });
    },
  );
}

export function installHTMLTableSectionElementMembers(
  binding: DOMRealmBindingContext,
): void {
  binding.attribute(
    binding.htmlTableSectionElementPrototype,
    "rows",
    (thisValue) => {
      const section = binding.htmlTableSectionElement(thisValue);
      return section === null
        ? binding.typeError("Invalid HTMLTableSectionElement receiver for rows")
        : normal(binding.wrap(section.rows));
    },
  );
}

export function installHTMLTableRowElementMembers(
  binding: DOMRealmBindingContext,
): void {
  binding.attribute(
    binding.htmlTableRowElementPrototype,
    "cells",
    (thisValue) => {
      const row = binding.htmlTableRowElement(thisValue);
      return row === null
        ? binding.typeError("Invalid HTMLTableRowElement receiver for cells")
        : normal(binding.wrap(row.cells));
    },
  );
}

export function installHTMLTemplateElementMembers(
  binding: DOMRealmBindingContext,
): void {
  binding.attribute(
    binding.htmlTemplateElementPrototype,
    "content",
    (thisValue) => {
      const template = binding.htmlTemplateElement(thisValue);
      return template === null
        ? binding.typeError("Invalid HTMLTemplateElement receiver")
        : normal(binding.wrap(template.content));
    },
  );
}
