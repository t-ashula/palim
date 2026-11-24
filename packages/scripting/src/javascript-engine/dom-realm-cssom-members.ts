import {
  CSSConditionRule,
  CSSCounterStyleRule,
  CSSFontFaceRule,
  CSSFontFeatureValuesMap,
  CSSFontFeatureValuesRule,
  CSSGroupingRule,
  CSSImportRule,
  CSSKeyframeRule,
  CSSKeyframesRule,
  CSSMediaRule,
  CSSNamespaceRule,
  CSSPageRule,
  CSSRule,
  CSSRuleList,
  CSSStyleRule,
  CSSStyleSheet,
  MediaList,
  StyleSheetList,
} from "@palim/core";

import type { EngineResult, EngineValue } from "./adapter.js";
import { normal, thrown } from "./adapter.js";
import type { DOMRealmBindingContext } from "./dom-realm-binding-context.js";

export function installCSSOMMembers(binding: DOMRealmBindingContext): void {
  installRuleMembers(binding);
  installSpecificRuleMembers(binding);
  installFontFeatureValuesMapMembers(binding);
  installGroupingRuleMembers(binding);
  installConditionRuleMembers(binding);
  installMediaRuleMembers(binding);
  installRuleListMembers(binding);
  installMediaListMembers(binding);
  installStyleSheetMembers(binding);
  installStyleSheetListMembers(binding);
}

function installSpecificRuleMembers(binding: DOMRealmBindingContext): void {
  for (const prototype of [
    binding.cssFontFaceRulePrototype,
    binding.cssKeyframeRulePrototype,
  ]) {
    binding.attribute(
      prototype,
      "style",
      (thisValue) => {
        const rule = declarationRule(binding, thisValue);
        return rule === null
          ? binding.typeError("Invalid CSS declaration rule receiver")
          : normal(binding.wrap(rule.style));
      },
      (thisValue, argumentsList) => {
        const rule = declarationRule(binding, thisValue);
        if (rule === null) {
          return binding.typeError("Invalid CSS declaration rule receiver");
        }
        const value = binding.stringArgument(argumentsList, 0, "style");
        if (value.type === "throw") {
          return value;
        }
        rule.style.cssText = value.value;
        return binding.undefined();
      },
    );
  }
  binding.attribute(
    binding.cssPageRulePrototype,
    "selectorText",
    (thisValue) => {
      const rule = cssPageRule(binding, thisValue);
      return rule === null
        ? binding.typeError("Invalid CSSPageRule receiver")
        : binding.primitive(rule.selectorText);
    },
    (thisValue, argumentsList) => {
      const rule = cssPageRule(binding, thisValue);
      if (rule === null) {
        return binding.typeError("Invalid CSSPageRule receiver");
      }
      const value = binding.stringArgument(argumentsList, 0, "selectorText");
      if (value.type === "throw") {
        return value;
      }
      rule.selectorText = value.value;
      return binding.undefined();
    },
  );
  binding.attribute(
    binding.cssPageRulePrototype,
    "style",
    (thisValue) => {
      const rule = cssPageRule(binding, thisValue);
      return rule === null
        ? binding.typeError("Invalid CSSPageRule receiver")
        : normal(binding.wrap(rule.style));
    },
    (thisValue, argumentsList) => {
      const rule = cssPageRule(binding, thisValue);
      if (rule === null) {
        return binding.typeError("Invalid CSSPageRule receiver");
      }
      const value = binding.stringArgument(argumentsList, 0, "style");
      if (value.type === "throw") {
        return value;
      }
      rule.style.cssText = value.value;
      return binding.undefined();
    },
  );
  binding.attribute(
    binding.cssKeyframeRulePrototype,
    "keyText",
    (thisValue) => {
      const rule = cssKeyframeRule(binding, thisValue);
      return rule === null
        ? binding.typeError("Invalid CSSKeyframeRule receiver")
        : binding.primitive(rule.keyText);
    },
    (thisValue, argumentsList) => {
      const rule = cssKeyframeRule(binding, thisValue);
      if (rule === null) {
        return binding.typeError("Invalid CSSKeyframeRule receiver");
      }
      const value = binding.stringArgument(argumentsList, 0, "keyText");
      if (value.type === "throw") {
        return value;
      }
      return binding.domOperationResult(() => {
        rule.keyText = value.value;
        return binding.undefined();
      });
    },
  );
  binding.attribute(
    binding.cssKeyframesRulePrototype,
    "name",
    (thisValue) => {
      const rule = cssKeyframesRule(binding, thisValue);
      return rule === null
        ? binding.typeError("Invalid CSSKeyframesRule receiver")
        : binding.primitive(rule.name);
    },
    (thisValue, argumentsList) => {
      const rule = cssKeyframesRule(binding, thisValue);
      if (rule === null) {
        return binding.typeError("Invalid CSSKeyframesRule receiver");
      }
      const value = binding.stringArgument(argumentsList, 0, "name");
      if (value.type === "throw") {
        return value;
      }
      rule.name = value.value;
      return binding.undefined();
    },
  );
  binding.attribute(
    binding.cssKeyframesRulePrototype,
    "cssRules",
    (thisValue) => {
      const rule = cssKeyframesRule(binding, thisValue);
      return rule === null
        ? binding.typeError("Invalid CSSKeyframesRule receiver")
        : normal(binding.wrap(rule.cssRules));
    },
  );
  binding.attribute(
    binding.cssKeyframesRulePrototype,
    "length",
    (thisValue) => {
      const rule = cssKeyframesRule(binding, thisValue);
      return rule === null
        ? binding.typeError("Invalid CSSKeyframesRule receiver")
        : binding.primitive(rule.length);
    },
  );
  for (const name of ["appendRule", "deleteRule"] as const) {
    binding.method(
      binding.cssKeyframesRulePrototype,
      name,
      1,
      (thisValue, argumentsList) => {
        const rule = cssKeyframesRule(binding, thisValue);
        if (rule === null) {
          return binding.typeError("Invalid CSSKeyframesRule receiver");
        }
        const value = binding.stringArgument(argumentsList, 0, name);
        if (value.type === "throw") {
          return value;
        }
        rule[name](value.value);
        return binding.undefined();
      },
    );
  }
  binding.method(
    binding.cssKeyframesRulePrototype,
    "findRule",
    1,
    (thisValue, argumentsList) => {
      const rule = cssKeyframesRule(binding, thisValue);
      if (rule === null) {
        return binding.typeError("Invalid CSSKeyframesRule receiver");
      }
      const value = binding.stringArgument(argumentsList, 0, "findRule");
      return value.type === "throw"
        ? value
        : binding.platformValue(rule.findRule(value.value));
    },
  );
  for (const [prototype, property, read] of [
    [
      binding.cssNamespaceRulePrototype,
      "namespaceURI",
      (rule: CSSNamespaceRule) => rule.namespaceURI,
    ],
    [
      binding.cssNamespaceRulePrototype,
      "prefix",
      (rule: CSSNamespaceRule) => rule.prefix,
    ],
  ] as const) {
    binding.attribute(prototype, property, (thisValue) => {
      const rule = cssNamespaceRule(binding, thisValue);
      return rule === null
        ? binding.typeError("Invalid CSSNamespaceRule receiver")
        : binding.primitive(read(rule));
    });
  }
  binding.attribute(
    binding.cssCounterStyleRulePrototype,
    "name",
    (thisValue) => {
      const rule = cssCounterStyleRule(binding, thisValue);
      return rule === null
        ? binding.typeError("Invalid CSSCounterStyleRule receiver")
        : binding.primitive(rule.name);
    },
  );
  binding.attribute(
    binding.cssFontFeatureValuesRulePrototype,
    "fontFamily",
    (thisValue) => {
      const rule = cssFontFeatureValuesRule(binding, thisValue);
      return rule === null
        ? binding.typeError("Invalid CSSFontFeatureValuesRule receiver")
        : binding.primitive(rule.fontFamily);
    },
    (thisValue, argumentsList) => {
      const rule = cssFontFeatureValuesRule(binding, thisValue);
      if (rule === null) {
        return binding.typeError("Invalid CSSFontFeatureValuesRule receiver");
      }
      const value = binding.stringArgument(argumentsList, 0, "fontFamily");
      if (value.type === "throw") {
        return value;
      }
      rule.fontFamily = value.value;
      return binding.undefined();
    },
  );
  for (const name of [
    "annotation",
    "ornaments",
    "stylistic",
    "swash",
    "characterVariant",
    "styleset",
    "historicalForms",
  ] as const) {
    binding.attribute(
      binding.cssFontFeatureValuesRulePrototype,
      name,
      (thisValue) => {
        const rule = cssFontFeatureValuesRule(binding, thisValue);
        return rule === null
          ? binding.typeError("Invalid CSSFontFeatureValuesRule receiver")
          : normal(binding.wrap(rule[name]));
      },
    );
  }
}

function installFontFeatureValuesMapMembers(
  binding: DOMRealmBindingContext,
): void {
  const prototype = binding.cssFontFeatureValuesMapPrototype;
  binding.attribute(prototype, "size", (thisValue) => {
    const map = cssFontFeatureValuesMap(binding, thisValue);
    return map === null
      ? binding.typeError("Invalid CSSFontFeatureValuesMap receiver")
      : binding.primitive(map.size);
  });
  for (const name of ["get", "has", "delete"] as const) {
    binding.method(prototype, name, 1, (thisValue, argumentsList) => {
      const map = cssFontFeatureValuesMap(binding, thisValue);
      if (map === null) {
        return binding.typeError("Invalid CSSFontFeatureValuesMap receiver");
      }
      const key = binding.stringArgument(argumentsList, 0, name);
      if (key.type === "throw") {
        return key;
      }
      if (name === "get") {
        const values = map.get(key.value);
        return values === undefined
          ? binding.undefined()
          : normal(
              binding.engine.createArray(
                binding.realm,
                values.map((value) => binding.engine.fromPrimitive(value)),
              ),
            );
      }
      return binding.primitive(map[name](key.value));
    });
  }
  binding.method(prototype, "set", 2, (thisValue, argumentsList) => {
    const map = cssFontFeatureValuesMap(binding, thisValue);
    if (map === null) {
      return binding.typeError("Invalid CSSFontFeatureValuesMap receiver");
    }
    const key = binding.stringArgument(argumentsList, 0, "set");
    if (key.type === "throw") {
      return key;
    }
    const input = argumentsList[1];
    if (input === undefined) {
      return binding.typeError("set requires 2 argument(s)");
    }
    const inputObject = binding.engine.asObject(input);
    if (inputObject === null) {
      const value = binding.unsignedLongArgument([input], 0, "set");
      if (value.type === "throw") {
        return value;
      }
      map.set(key.value, value.value);
    } else {
      const sequence = binding.context.iterableValues(inputObject);
      if (sequence.type === "throw") {
        return sequence;
      }
      if (sequence.value === null) {
        return binding.typeError(
          "set values must be an unsigned long or sequence",
        );
      }
      const values: number[] = [];
      for (const item of sequence.value) {
        const value = binding.unsignedLongArgument([item], 0, "set");
        if (value.type === "throw") {
          return value;
        }
        values.push(value.value);
      }
      map.set(key.value, values);
    }
    return normal(binding.wrap(map));
  });
  binding.method(prototype, "clear", 0, (thisValue) => {
    const map = cssFontFeatureValuesMap(binding, thisValue);
    if (map === null) {
      return binding.typeError("Invalid CSSFontFeatureValuesMap receiver");
    }
    map.clear();
    return binding.undefined();
  });
}

function installGroupingRuleMembers(binding: DOMRealmBindingContext): void {
  binding.attribute(
    binding.cssGroupingRulePrototype,
    "cssRules",
    (thisValue) => {
      const rule = cssGroupingRule(binding, thisValue);
      return rule === null
        ? binding.typeError("Invalid CSSGroupingRule receiver")
        : normal(binding.wrap(rule.cssRules));
    },
  );
  binding.method(
    binding.cssGroupingRulePrototype,
    "insertRule",
    1,
    (thisValue, argumentsList) => {
      const groupingRule = cssGroupingRule(binding, thisValue);
      if (groupingRule === null) {
        return binding.typeError("Invalid CSSGroupingRule receiver");
      }
      const rule = binding.stringArgument(argumentsList, 0, "insertRule");
      if (rule.type === "throw") {
        return rule;
      }
      if (argumentsList[1] === undefined) {
        return binding.domOperationResult(() =>
          binding.primitive(groupingRule.insertRule(rule.value)),
        );
      }
      const index = binding.unsignedLongArgument(
        argumentsList,
        1,
        "insertRule",
      );
      return index.type === "throw"
        ? index
        : binding.domOperationResult(() =>
            binding.primitive(groupingRule.insertRule(rule.value, index.value)),
          );
    },
  );
  binding.method(
    binding.cssGroupingRulePrototype,
    "deleteRule",
    1,
    (thisValue, argumentsList) => {
      const rule = cssGroupingRule(binding, thisValue);
      if (rule === null) {
        return binding.typeError("Invalid CSSGroupingRule receiver");
      }
      const index = binding.unsignedLongArgument(
        argumentsList,
        0,
        "deleteRule",
      );
      if (index.type === "throw") {
        return index;
      }
      return binding.domOperationResult(() => {
        rule.deleteRule(index.value);
        return binding.undefined();
      });
    },
  );
}

function installConditionRuleMembers(binding: DOMRealmBindingContext): void {
  binding.attribute(
    binding.cssConditionRulePrototype,
    "conditionText",
    (thisValue) => {
      const rule = cssConditionRule(binding, thisValue);
      return rule === null
        ? binding.typeError("Invalid CSSConditionRule receiver")
        : binding.primitive(rule.conditionText);
    },
  );
}

function installMediaRuleMembers(binding: DOMRealmBindingContext): void {
  binding.attribute(binding.cssMediaRulePrototype, "media", (thisValue) => {
    const rule = cssMediaRule(binding, thisValue);
    return rule === null
      ? binding.typeError("Invalid CSSMediaRule receiver")
      : normal(binding.wrap(rule.media));
  });
}

function installMediaListMembers(binding: DOMRealmBindingContext): void {
  binding.attribute(
    binding.mediaListPrototype,
    "mediaText",
    (thisValue) => {
      const list = mediaList(binding, thisValue);
      return list === null
        ? binding.typeError("Invalid MediaList receiver")
        : binding.primitive(list.mediaText);
    },
    (thisValue, argumentsList) => {
      const list = mediaList(binding, thisValue);
      if (list === null) {
        return binding.typeError("Invalid MediaList receiver");
      }
      const value = binding.legacyNullToEmptyStringArgument(
        argumentsList,
        0,
        "mediaText",
      );
      if (value.type === "throw") {
        return value;
      }
      list.mediaText = value.value;
      return binding.undefined();
    },
  );
  binding.attribute(binding.mediaListPrototype, "length", (thisValue) => {
    const list = mediaList(binding, thisValue);
    return list === null
      ? binding.typeError("Invalid MediaList receiver")
      : binding.primitive(list.length);
  });
  binding.method(
    binding.mediaListPrototype,
    "item",
    1,
    (thisValue, argumentsList) => {
      const list = mediaList(binding, thisValue);
      if (list === null) {
        return binding.typeError("Invalid MediaList receiver");
      }
      const index = binding.unsignedLongArgument(argumentsList, 0, "item");
      return index.type === "throw"
        ? index
        : binding.primitive(list.item(index.value));
    },
  );
  for (const name of ["appendMedium", "deleteMedium"] as const) {
    binding.method(
      binding.mediaListPrototype,
      name,
      1,
      (thisValue, argumentsList) => {
        const list = mediaList(binding, thisValue);
        if (list === null) {
          return binding.typeError("Invalid MediaList receiver");
        }
        const medium = binding.stringArgument(argumentsList, 0, name);
        if (medium.type === "throw") {
          return medium;
        }
        return binding.domOperationResult(() => {
          list[name](medium.value);
          return binding.undefined();
        });
      },
    );
  }
  binding.method(binding.mediaListPrototype, "toString", 0, (thisValue) => {
    const list = mediaList(binding, thisValue);
    return list === null
      ? binding.typeError("Invalid MediaList receiver")
      : binding.primitive(list.toString());
  });
}

function installRuleMembers(binding: DOMRealmBindingContext): void {
  binding.attribute(binding.cssRulePrototype, "cssText", (thisValue) => {
    const rule = cssRule(binding, thisValue);
    return rule === null
      ? binding.typeError("Invalid CSSRule receiver")
      : binding.primitive(rule.cssText);
  });
  binding.attribute(binding.cssRulePrototype, "parentRule", (thisValue) => {
    const rule = cssRule(binding, thisValue);
    return rule === null
      ? binding.typeError("Invalid CSSRule receiver")
      : binding.platformValue(rule.parentRule);
  });
  binding.attribute(
    binding.cssRulePrototype,
    "parentStyleSheet",
    (thisValue) => {
      const rule = cssRule(binding, thisValue);
      return rule === null
        ? binding.typeError("Invalid CSSRule receiver")
        : binding.platformValue(rule.parentStyleSheet);
    },
  );
  binding.attribute(binding.cssRulePrototype, "type", (thisValue) => {
    const rule = cssRule(binding, thisValue);
    return rule === null
      ? binding.typeError("Invalid CSSRule receiver")
      : binding.primitive(rule.type);
  });
  binding.attribute(
    binding.cssStyleRulePrototype,
    "selectorText",
    (thisValue) => {
      const rule = cssStyleRule(binding, thisValue);
      return rule === null
        ? binding.typeError("Invalid CSSStyleRule receiver")
        : binding.primitive(rule.selectorText);
    },
    (thisValue, argumentsList) => {
      const rule = cssStyleRule(binding, thisValue);
      if (rule === null) {
        return binding.typeError("Invalid CSSStyleRule receiver");
      }
      const value = binding.stringArgument(argumentsList, 0, "selectorText");
      if (value.type === "throw") {
        return value;
      }
      rule.selectorText = value.value;
      return binding.undefined();
    },
  );
  binding.attribute(
    binding.cssStyleRulePrototype,
    "style",
    (thisValue) => {
      const rule = cssStyleRule(binding, thisValue);
      return rule === null
        ? binding.typeError("Invalid CSSStyleRule receiver")
        : normal(binding.wrap(rule.style));
    },
    (thisValue, argumentsList) => {
      const rule = cssStyleRule(binding, thisValue);
      if (rule === null) {
        return binding.typeError("Invalid CSSStyleRule receiver");
      }
      const value = binding.stringArgument(argumentsList, 0, "style");
      if (value.type === "throw") {
        return value;
      }
      rule.style.cssText = value.value;
      return binding.undefined();
    },
  );
  binding.attribute(binding.cssImportRulePrototype, "href", (thisValue) => {
    const rule = cssImportRule(binding, thisValue);
    return rule === null
      ? binding.typeError("Invalid CSSImportRule receiver")
      : binding.primitive(rule.href);
  });
  binding.attribute(binding.cssImportRulePrototype, "media", (thisValue) => {
    const rule = cssImportRule(binding, thisValue);
    return rule === null
      ? binding.typeError("Invalid CSSImportRule receiver")
      : normal(binding.wrap(rule.media));
  });
  binding.attribute(
    binding.cssImportRulePrototype,
    "styleSheet",
    (thisValue) => {
      const rule = cssImportRule(binding, thisValue);
      return rule === null
        ? binding.typeError("Invalid CSSImportRule receiver")
        : binding.platformValue(rule.styleSheet);
    },
  );
  for (const name of ["layerName", "supportsText"] as const) {
    binding.attribute(binding.cssImportRulePrototype, name, (thisValue) => {
      const rule = cssImportRule(binding, thisValue);
      return rule === null
        ? binding.typeError("Invalid CSSImportRule receiver")
        : binding.primitive(rule[name]);
    });
  }
}

function installRuleListMembers(binding: DOMRealmBindingContext): void {
  binding.attribute(binding.cssRuleListPrototype, "length", (thisValue) => {
    const list = cssRuleList(binding, thisValue);
    return list === null
      ? binding.typeError("Invalid CSSRuleList receiver")
      : binding.primitive(list.length);
  });
  binding.method(
    binding.cssRuleListPrototype,
    "item",
    1,
    (thisValue, argumentsList) => {
      const list = cssRuleList(binding, thisValue);
      if (list === null) {
        return binding.typeError("Invalid CSSRuleList receiver");
      }
      const index = binding.unsignedLongArgument(argumentsList, 0, "item");
      return index.type === "throw"
        ? index
        : binding.platformValue(list.item(index.value));
    },
  );
}

function installStyleSheetMembers(binding: DOMRealmBindingContext): void {
  for (const name of ["href", "type"] as const) {
    binding.attribute(binding.cssStyleSheetPrototype, name, (thisValue) => {
      const sheet = cssStyleSheet(binding, thisValue);
      return sheet === null
        ? binding.typeError("Invalid CSSStyleSheet receiver")
        : binding.primitive(sheet[name]);
    });
  }
  binding.attribute(
    binding.cssStyleSheetPrototype,
    "ownerRule",
    (thisValue) => {
      const sheet = cssStyleSheet(binding, thisValue);
      return sheet === null
        ? binding.typeError("Invalid CSSStyleSheet receiver")
        : binding.platformValue(sheet.ownerRule);
    },
  );
  binding.attribute(
    binding.cssStyleSheetPrototype,
    "parentStyleSheet",
    (thisValue) => {
      const sheet = cssStyleSheet(binding, thisValue);
      return sheet === null
        ? binding.typeError("Invalid CSSStyleSheet receiver")
        : binding.platformValue(sheet.parentStyleSheet);
    },
  );
  binding.attribute(
    binding.cssStyleSheetPrototype,
    "disabled",
    (thisValue) => {
      const sheet = cssStyleSheet(binding, thisValue);
      return sheet === null
        ? binding.typeError("Invalid CSSStyleSheet receiver")
        : binding.primitive(sheet.disabled);
    },
    (thisValue, argumentsList) => {
      const sheet = cssStyleSheet(binding, thisValue);
      if (sheet === null) {
        return binding.typeError("Invalid CSSStyleSheet receiver");
      }
      sheet.disabled = binding.engine.toBoolean(
        argumentsList[0] ?? binding.engine.fromPrimitive(undefined),
      );
      return binding.undefined();
    },
  );
  binding.attribute(binding.cssStyleSheetPrototype, "media", (thisValue) => {
    const sheet = cssStyleSheet(binding, thisValue);
    return sheet === null
      ? binding.typeError("Invalid CSSStyleSheet receiver")
      : normal(binding.wrap(sheet.media));
  });
  binding.attribute(
    binding.cssStyleSheetPrototype,
    "ownerNode",
    (thisValue) => {
      const sheet = cssStyleSheet(binding, thisValue);
      return sheet === null
        ? binding.typeError("Invalid CSSStyleSheet receiver")
        : binding.platformValue(sheet.ownerNode);
    },
  );
  binding.attribute(binding.cssStyleSheetPrototype, "title", (thisValue) => {
    const sheet = cssStyleSheet(binding, thisValue);
    return sheet === null
      ? binding.typeError("Invalid CSSStyleSheet receiver")
      : binding.primitive(sheet.title);
  });
  for (const name of ["cssRules", "rules"] as const) {
    binding.attribute(binding.cssStyleSheetPrototype, name, (thisValue) => {
      const sheet = cssStyleSheet(binding, thisValue);
      if (sheet === null) {
        return binding.typeError("Invalid CSSStyleSheet receiver");
      }
      return binding.domOperationResult(() =>
        normal(binding.wrap(sheet[name])),
      );
    });
  }
  binding.method(
    binding.cssStyleSheetPrototype,
    "insertRule",
    1,
    (thisValue, argumentsList) => {
      const sheet = cssStyleSheet(binding, thisValue);
      if (sheet === null) {
        return binding.typeError("Invalid CSSStyleSheet receiver");
      }
      const rule = binding.stringArgument(argumentsList, 0, "insertRule");
      if (rule.type === "throw") {
        return rule;
      }
      if (argumentsList[1] === undefined) {
        return binding.domOperationResult(() =>
          binding.primitive(sheet.insertRule(rule.value)),
        );
      }
      const index = binding.unsignedLongArgument(
        argumentsList,
        1,
        "insertRule",
      );
      return index.type === "throw"
        ? index
        : binding.domOperationResult(() =>
            binding.primitive(sheet.insertRule(rule.value, index.value)),
          );
    },
  );
  binding.method(
    binding.cssStyleSheetPrototype,
    "deleteRule",
    1,
    (thisValue, argumentsList) => {
      const sheet = cssStyleSheet(binding, thisValue);
      if (sheet === null) {
        return binding.typeError("Invalid CSSStyleSheet receiver");
      }
      const index = binding.unsignedLongArgument(
        argumentsList,
        0,
        "deleteRule",
      );
      if (index.type === "throw") {
        return index;
      }
      return binding.domOperationResult(() => {
        sheet.deleteRule(index.value);
        return binding.undefined();
      });
    },
  );
  binding.method(
    binding.cssStyleSheetPrototype,
    "removeRule",
    0,
    (thisValue, argumentsList) => {
      const sheet = cssStyleSheet(binding, thisValue);
      if (sheet === null) {
        return binding.typeError("Invalid CSSStyleSheet receiver");
      }
      if (argumentsList[0] === undefined) {
        return binding.domOperationResult(() => {
          sheet.removeRule();
          return binding.undefined();
        });
      }
      const index = binding.unsignedLongArgument(
        argumentsList,
        0,
        "removeRule",
      );
      if (index.type === "throw") {
        return index;
      }
      return binding.domOperationResult(() => {
        sheet.removeRule(index.value);
        return binding.undefined();
      });
    },
  );
  binding.method(
    binding.cssStyleSheetPrototype,
    "addRule",
    0,
    (thisValue, argumentsList) => {
      const sheet = cssStyleSheet(binding, thisValue);
      if (sheet === null) {
        return binding.typeError("Invalid CSSStyleSheet receiver");
      }
      const selector =
        argumentsList[0] === undefined
          ? normal("undefined")
          : binding.stringArgument(argumentsList, 0, "addRule");
      if (selector.type === "throw") {
        return selector;
      }
      const block =
        argumentsList[1] === undefined
          ? normal("undefined")
          : binding.stringArgument(argumentsList, 1, "addRule");
      if (block.type === "throw") {
        return block;
      }
      if (argumentsList[2] === undefined) {
        return binding.domOperationResult(() =>
          binding.primitive(sheet.addRule(selector.value, block.value)),
        );
      }
      const index = binding.unsignedLongArgument(argumentsList, 2, "addRule");
      return index.type === "throw"
        ? index
        : binding.domOperationResult(() =>
            binding.primitive(
              sheet.addRule(selector.value, block.value, index.value),
            ),
          );
    },
  );
  binding.method(
    binding.cssStyleSheetPrototype,
    "replaceSync",
    1,
    (thisValue, argumentsList) => {
      const sheet = cssStyleSheet(binding, thisValue);
      if (sheet === null) {
        return binding.typeError("Invalid CSSStyleSheet receiver");
      }
      const text = binding.stringArgument(argumentsList, 0, "replaceSync");
      if (text.type === "throw") {
        return text;
      }
      return binding.domOperationResult(() => {
        sheet.replaceSync(text.value);
        return binding.undefined();
      });
    },
  );
  binding.method(
    binding.cssStyleSheetPrototype,
    "replace",
    1,
    (thisValue, argumentsList) => {
      const sheet = cssStyleSheet(binding, thisValue);
      if (sheet === null) {
        return binding.typeError("Invalid CSSStyleSheet receiver");
      }
      const text = binding.stringArgument(argumentsList, 0, "replace");
      if (text.type === "throw") {
        return text;
      }
      const replacement = binding.domOperationResult(() => {
        sheet.replaceSync(text.value);
        return normal(binding.wrap(sheet));
      });
      return replacement.type === "throw"
        ? realmPromise(binding, "reject", replacement.value)
        : realmPromise(binding, "resolve", replacement.value);
    },
  );
}

function realmPromise(
  binding: DOMRealmBindingContext,
  methodName: "resolve" | "reject",
  value: EngineValue,
): EngineResult<EngineValue> {
  const constructorResult = binding.engine.get(
    binding.realm,
    binding.engine.globalObject(binding.realm),
    "Promise",
  );
  if (constructorResult.type === "throw") {
    return constructorResult;
  }
  const constructor = binding.engine.asObject(constructorResult.value);
  if (constructor === null) {
    return thrown(
      binding.engine.createTypeError(binding.realm, "Promise is unavailable"),
    );
  }
  const methodResult = binding.engine.get(
    binding.realm,
    constructor,
    methodName,
  );
  if (methodResult.type === "throw") {
    return methodResult;
  }
  const method = binding.engine.asCallable(methodResult.value);
  return method === null
    ? thrown(
        binding.engine.createTypeError(
          binding.realm,
          `Promise.${methodName} is not callable`,
        ),
      )
    : binding.context.call(method, constructor, [value]);
}

function installStyleSheetListMembers(binding: DOMRealmBindingContext): void {
  binding.attribute(binding.styleSheetListPrototype, "length", (thisValue) => {
    const list = styleSheetList(binding, thisValue);
    return list === null
      ? binding.typeError("Invalid StyleSheetList receiver")
      : binding.primitive(list.length);
  });
  binding.method(
    binding.styleSheetListPrototype,
    "item",
    1,
    (thisValue, argumentsList) => {
      const list = styleSheetList(binding, thisValue);
      if (list === null) {
        return binding.typeError("Invalid StyleSheetList receiver");
      }
      const index = binding.unsignedLongArgument(argumentsList, 0, "item");
      return index.type === "throw"
        ? index
        : binding.platformValue(list.item(index.value));
    },
  );
}

function cssRule(
  binding: DOMRealmBindingContext,
  value: Parameters<DOMRealmBindingContext["interfaceObject"]>[0],
): CSSRule | null {
  const object = binding.interfaceObject(value);
  return object instanceof CSSRule ? object : null;
}

function cssGroupingRule(
  binding: DOMRealmBindingContext,
  value: Parameters<DOMRealmBindingContext["interfaceObject"]>[0],
): CSSGroupingRule | null {
  const object = binding.interfaceObject(value);
  return object instanceof CSSGroupingRule ? object : null;
}

function cssConditionRule(
  binding: DOMRealmBindingContext,
  value: Parameters<DOMRealmBindingContext["interfaceObject"]>[0],
): CSSConditionRule | null {
  const object = binding.interfaceObject(value);
  return object instanceof CSSConditionRule ? object : null;
}

function cssMediaRule(
  binding: DOMRealmBindingContext,
  value: Parameters<DOMRealmBindingContext["interfaceObject"]>[0],
): CSSMediaRule | null {
  const object = binding.interfaceObject(value);
  return object instanceof CSSMediaRule ? object : null;
}

function cssImportRule(
  binding: DOMRealmBindingContext,
  value: EngineValue,
): CSSImportRule | null {
  const object = binding.interfaceObject(value);
  return object instanceof CSSImportRule ? object : null;
}

function cssStyleRule(
  binding: DOMRealmBindingContext,
  value: Parameters<DOMRealmBindingContext["interfaceObject"]>[0],
): CSSStyleRule | null {
  const object = binding.interfaceObject(value);
  return object instanceof CSSStyleRule ? object : null;
}

function declarationRule(
  binding: DOMRealmBindingContext,
  value: EngineValue,
): CSSFontFaceRule | CSSKeyframeRule | null {
  const object = binding.interfaceObject(value);
  return object instanceof CSSFontFaceRule || object instanceof CSSKeyframeRule
    ? object
    : null;
}

function cssPageRule(
  binding: DOMRealmBindingContext,
  value: EngineValue,
): CSSPageRule | null {
  const object = binding.interfaceObject(value);
  return object instanceof CSSPageRule ? object : null;
}

function cssKeyframeRule(
  binding: DOMRealmBindingContext,
  value: EngineValue,
): CSSKeyframeRule | null {
  const object = binding.interfaceObject(value);
  return object instanceof CSSKeyframeRule ? object : null;
}

function cssKeyframesRule(
  binding: DOMRealmBindingContext,
  value: EngineValue,
): CSSKeyframesRule | null {
  const object = binding.interfaceObject(value);
  return object instanceof CSSKeyframesRule ? object : null;
}

function cssNamespaceRule(
  binding: DOMRealmBindingContext,
  value: EngineValue,
): CSSNamespaceRule | null {
  const object = binding.interfaceObject(value);
  return object instanceof CSSNamespaceRule ? object : null;
}

function cssCounterStyleRule(
  binding: DOMRealmBindingContext,
  value: EngineValue,
): CSSCounterStyleRule | null {
  const object = binding.interfaceObject(value);
  return object instanceof CSSCounterStyleRule ? object : null;
}

function cssFontFeatureValuesRule(
  binding: DOMRealmBindingContext,
  value: EngineValue,
): CSSFontFeatureValuesRule | null {
  const object = binding.interfaceObject(value);
  return object instanceof CSSFontFeatureValuesRule ? object : null;
}

function cssFontFeatureValuesMap(
  binding: DOMRealmBindingContext,
  value: EngineValue,
): CSSFontFeatureValuesMap | null {
  const object = binding.interfaceObject(value);
  return object instanceof CSSFontFeatureValuesMap ? object : null;
}

function cssRuleList(
  binding: DOMRealmBindingContext,
  value: Parameters<DOMRealmBindingContext["interfaceObject"]>[0],
): CSSRuleList | null {
  const object = binding.interfaceObject(value);
  return object instanceof CSSRuleList ? object : null;
}

function cssStyleSheet(
  binding: DOMRealmBindingContext,
  value: Parameters<DOMRealmBindingContext["interfaceObject"]>[0],
): CSSStyleSheet | null {
  const object = binding.interfaceObject(value);
  return object instanceof CSSStyleSheet ? object : null;
}

function mediaList(
  binding: DOMRealmBindingContext,
  value: Parameters<DOMRealmBindingContext["interfaceObject"]>[0],
): MediaList | null {
  const object = binding.interfaceObject(value);
  return object instanceof MediaList ? object : null;
}

function styleSheetList(
  binding: DOMRealmBindingContext,
  value: Parameters<DOMRealmBindingContext["interfaceObject"]>[0],
): StyleSheetList | null {
  const object = binding.interfaceObject(value);
  return object instanceof StyleSheetList ? object : null;
}
