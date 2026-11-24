import { describe, expect, test } from "vitest";

import {
  containsTopLevelImportRule,
  createConstructedCSSStyleSheet,
  createImportedCSSStyleSheet,
  CSSConditionRule,
  CSSContainerRule,
  CSSCounterStyleRule,
  CSSFontFaceRule,
  CSSFontFeatureValuesRule,
  CSSGroupingRule,
  CSSImportRule,
  CSSKeyframeRule,
  CSSKeyframesRule,
  CSSLayerBlockRule,
  CSSLayerStatementRule,
  CSSMediaRule,
  CSSNamespaceRule,
  CSSPageRule,
  CSSRule,
  CSSRuleList,
  CSSScopeRule,
  CSSStyleRule,
  CSSStyleSheet,
  CSSSupportsRule,
  MediaList,
  styleSheetForElement,
} from "../../src/cssom/index.js";
import { DOMParser } from "../../src/dom-parser.js";

describe("containsTopLevelImportRule", () => {
  test("recognizes only top-level import rules", () => {
    expect(containsTopLevelImportRule('@import "sheet.css";')).toBe(true);
    expect(containsTopLevelImportRule("@IMPORT url(sheet.css);")).toBe(true);
    expect(containsTopLevelImportRule('/* @import "ignored.css"; */')).toBe(
      false,
    );
    expect(
      containsTopLevelImportRule('a::before { content: "@import"; }'),
    ).toBe(false);
    expect(
      containsTopLevelImportRule("@media screen { @import url(x); }"),
    ).toBe(false);
  });
});

describe("CSSImportRule", () => {
  test("keeps import URLs and nested imported rules", () => {
    const sheet = createImportedCSSStyleSheet(
      '@import "nested.css" layer(theme) supports(display: grid) screen; main { color: green }',
      "https://example.test/css/root.css",
    );
    const rule = sheet.cssRules.item(0);

    expect(rule).toBeInstanceOf(CSSImportRule);
    expect(rule).toMatchObject({
      href: "nested.css",
      layerName: "theme",
      supportsText: "display: grid",
      type: CSSRule.IMPORT_RULE,
    });
    expect((rule as CSSImportRule).media.mediaText).toBe("screen");
    expect(rule?.parentStyleSheet).toBe(sheet);
    const importedSheet = (rule as CSSImportRule).styleSheet;
    expect(importedSheet.parentStyleSheet).toBe(sheet);
    expect(importedSheet.ownerRule).toBe(rule);
    expect(importedSheet.href).toBe("https://example.test/css/nested.css");

    sheet.deleteRule(0);
    expect(importedSheet.parentStyleSheet).toBeNull();
    expect(importedSheet.ownerRule).toBeNull();
  });

  test("drops import statements without a URL", () => {
    const sheet = createImportedCSSStyleSheet(
      "@import layer(theme); main { color: green }",
      "https://example.test/root.css",
    );

    expect(sheet.cssRules.length).toBe(1);
    expect(sheet.cssRules.item(0)).toBeInstanceOf(CSSStyleRule);
  });
});

describe("CSSRule", () => {
  test("returns the rule text and common rule metadata", () => {
    const rule = new CSSRule("@namespace svg url(example)");

    expect(rule.cssText).toBe("@namespace svg url(example)");
    expect(rule.parentRule).toBeNull();
    expect(rule.parentStyleSheet).toBeNull();
    expect(rule.type).toBe(CSSRule.STYLE_RULE);
    expect(rule.STYLE_RULE).toBe(CSSRule.STYLE_RULE);
  });

  test("updates the rule text", () => {
    const rule = new CSSRule("first");

    rule.cssText = "second";

    expect(rule.cssText).toBe("second");
  });
});

describe("typed CSS rules", () => {
  test("parses declaration and namespace rules", () => {
    const sheet = createImportedCSSStyleSheet(
      '@namespace svg url("http://www.w3.org/2000/svg"); @font-face { font-family: test; src: url(test.woff) } @page :first { margin: 1px }',
      "https://example.test/root.css",
    );

    expect(sheet.cssRules.item(0)).toBeInstanceOf(CSSNamespaceRule);
    expect(sheet.cssRules.item(0)).toMatchObject({
      namespaceURI: "http://www.w3.org/2000/svg",
      prefix: "svg",
      type: CSSRule.NAMESPACE_RULE,
    });
    const fontFace = sheet.cssRules.item(1);
    expect(fontFace).toBeInstanceOf(CSSFontFaceRule);
    expect(
      (fontFace as CSSFontFaceRule).style.getPropertyValue("font-family"),
    ).toBe("test");
    const page = sheet.cssRules.item(2);
    expect(page).toBeInstanceOf(CSSPageRule);
    expect((page as CSSPageRule).selectorText).toBe(":first");

    const pageRule = page as CSSPageRule;
    pageRule.selectorText = "Named:First";
    expect(pageRule.selectorText).toBe("Named:first");
    expect(pageRule.cssText).toBe("@page Named:first { margin: 1px; }");
    pageRule.selectorText = "Named:unknown";
    expect(pageRule.selectorText).toBe("Named:first");
  });

  test("parses and mutates keyframes rules", () => {
    const sheet = createImportedCSSStyleSheet(
      "@keyframes fade { from { opacity: 0 } 50%, to { opacity: 1 } }",
      "https://example.test/root.css",
    );
    const keyframes = sheet.cssRules.item(0);

    expect(keyframes).toBeInstanceOf(CSSKeyframesRule);
    const rule = keyframes as CSSKeyframesRule;
    expect(rule.name).toBe("fade");
    expect(rule.cssRules.length).toBe(2);
    expect(rule.cssRules.item(0)).toBeInstanceOf(CSSKeyframeRule);
    expect((rule.cssRules.item(0) as CSSKeyframeRule).keyText).toBe("0%");
    expect((rule.cssRules.item(1) as CSSKeyframeRule).keyText).toBe(
      "50%, 100%",
    );
    (rule.cssRules.item(0) as CSSKeyframeRule).keyText = "1e1%";
    expect((rule.cssRules.item(0) as CSSKeyframeRule).keyText).toBe("10%");
    expect(() => {
      (rule.cssRules.item(0) as CSSKeyframeRule).keyText = "invalid";
    }).toThrow(expect.objectContaining({ name: "SyntaxError" }));

    rule.appendRule("25% { opacity: 0.25 }");
    expect(rule.findRule("25%")).toBe(rule.cssRules.item(2));
    const removed = rule.findRule("25%");
    rule.deleteRule("25%");
    expect(rule.findRule("25%")).toBeNull();
    expect(removed?.parentRule).toBeNull();
    expect(removed?.parentStyleSheet).toBeNull();

    rule.name = "initial";
    expect(rule.name).toBe("initial");
    expect(rule.cssText).toContain('@keyframes "initial"');

    rule.name = "default";
    expect(rule.name).toBe("default");
    expect(rule.cssText).toContain('@keyframes "default"');
  });

  test("parses counter style and font feature values rules", () => {
    const sheet = createImportedCSSStyleSheet(
      "@counter-style dots { system: cyclic; symbols: • } @font-feature-values Test { @styleset { nice: 1 } }",
      "https://example.test/root.css",
    );

    expect(sheet.cssRules.item(0)).toBeInstanceOf(CSSCounterStyleRule);
    expect(sheet.cssRules.item(1)).toBeInstanceOf(CSSFontFeatureValuesRule);
    const rule = sheet.cssRules.item(1) as CSSFontFeatureValuesRule;
    expect(rule.type).toBe(CSSRule.FONT_FEATURE_VALUES_RULE);
    expect(rule.fontFamily).toBe("Test");
    expect(rule.styleset.get("nice")).toEqual([1]);
    expect(rule.annotation.size).toBe(0);

    rule.fontFamily = "Changed";
    rule.styleset.set("nice", [4, 2]);
    rule.annotation.set("note", 3);
    expect(rule.cssText).toBe(
      "@font-feature-values Changed { @annotation { note: 3; } @styleset { nice: 4 2; } }",
    );
    expect(rule.styleset.delete("nice")).toBe(true);
    expect(rule.styleset.size).toBe(0);
  });

  test("parses conditional and layer grouping rules", () => {
    const sheet = createImportedCSSStyleSheet(
      "@supports (display: grid) { main { display: grid } } @container (width > 1px) { main { color: red } } @scope (.card) { main { color: blue } } @layer reset { main { margin: 0 } } @layer theme, components;",
      "https://example.test/root.css",
    );

    expect(sheet.cssRules.item(0)).toBeInstanceOf(CSSSupportsRule);
    expect(sheet.cssRules.item(1)).toBeInstanceOf(CSSContainerRule);
    expect(sheet.cssRules.item(2)).toBeInstanceOf(CSSScopeRule);
    expect(sheet.cssRules.item(3)).toBeInstanceOf(CSSLayerBlockRule);
    expect(sheet.cssRules.item(4)).toBeInstanceOf(CSSLayerStatementRule);
  });
});

describe("CSSStyleRule", () => {
  test("serializes its selector and declarations", () => {
    const rule = new CSSStyleRule("main", "display: block");

    expect(rule).toBeInstanceOf(CSSRule);
    expect(rule.selectorText).toBe("main");
    expect(rule.cssText).toBe("main { display: block }");
    expect(rule.style).toBe(rule.style);
    expect(rule.style.parentRule).toBe(rule);
    expect(rule.style.cssText).toBe("display: block;");
  });

  test("updates a valid selector", () => {
    const rule = new CSSStyleRule("main", "display: block");

    rule.selectorText = "article";

    expect(rule.selectorText).toBe("article");
    expect(rule.cssText).toBe("article { display: block; }");
  });

  test("resolves namespace prefixes when updating a selector", () => {
    const sheet = createImportedCSSStyleSheet(
      '@namespace url("http://www.w3.org/1999/xhtml"); @namespace svg url("http://www.w3.org/2000/svg"); svg|*.initial { display: block }',
      "https://example.test/style.css",
    );
    const rule = sheet.cssRules.item(2) as CSSStyleRule;

    rule.selectorText = "svg|*.changed  ";
    expect(rule.selectorText).toBe("svg|*.changed");

    rule.selectorText = " *.changed  ";
    expect(rule.selectorText).toBe(".changed");

    rule.selectorText = "span  article";
    expect(rule.selectorText).toBe("span article");

    rule.selectorText = ":before";
    expect(rule.selectorText).toBe("::before");

    rule.selectorText = "unknown|*.ignored";
    expect(rule.selectorText).toBe("::before");
  });

  test("ignores an empty selector", () => {
    const rule = new CSSStyleRule("main", "display: block");

    rule.selectorText = "  ";

    expect(rule.selectorText).toBe("main");
    expect(rule.cssText).toBe("main { display: block }");
  });

  test("updates from valid style rule text", () => {
    const rule = new CSSStyleRule("main", "display: block");

    rule.cssText = "article { display: none }";

    expect(rule.selectorText).toBe("article");
    expect(rule.cssText).toBe("article { display: none; }");
  });

  test("ignores invalid style rule text", () => {
    const rule = new CSSStyleRule("main", "display: block");

    rule.cssText = "invalid";

    expect(rule.selectorText).toBe("main");
    expect(rule.cssText).toBe("main { display: block }");
  });

  test("updates rule text through its declaration object", () => {
    const rule = new CSSStyleRule("main", "display: block");

    rule.style.setProperty("display", "none");

    expect(rule.style.getPropertyValue("display")).toBe("none");
    expect(rule.cssText).toBe("main { display: none; }");
  });

  test("updates the same declaration object when rule text changes", () => {
    const rule = new CSSStyleRule("main", "display: block");
    const style = rule.style;

    rule.cssText = "article { color: red }";

    expect(rule.style).toBe(style);
    expect(style.getPropertyValue("display")).toBe("");
    expect(style.getPropertyValue("color")).toBe("red");
  });
});

describe("CSSRuleList", () => {
  test("reads the current rules returned by its input function", () => {
    const first = new CSSRule("first");
    const second = new CSSRule("second");
    const rules = [first];
    const list = new CSSRuleList(() => rules);

    expect(list.length).toBe(1);
    expect(list.item(0)).toBe(first);
    expect(list.item(1)).toBeNull();
    expect([...list]).toEqual([first]);

    rules.push(second);

    expect(list.length).toBe(2);
    expect(list.item(1)).toBe(second);
    expect([...list]).toEqual([first, second]);
  });
});

describe("MediaList", () => {
  test("parses and serializes the current media query list", () => {
    let source = "SCREEN, print";
    const list = new MediaList(
      () => source,
      (value) => {
        source = value;
      },
    );

    expect(list.mediaText).toBe("screen, print");
    expect(list.length).toBe(2);
    expect(list.item(-1)).toBeNull();
    expect(list.item(0)).toBe("screen");
    expect(list.item(2)).toBeNull();
    expect([...list]).toEqual(["screen", "print"]);
    expect(list.toString()).toBe("screen, print");
  });

  test("writes a serialized media query list through mediaText", () => {
    let source = "";
    const list = new MediaList(
      () => source,
      (value) => {
        source = value;
      },
    );

    list.mediaText = "SCREEN and (min-width:480px), print";

    expect(source).toBe("screen and (min-width: 480px), print");
    expect(list.mediaText).toBe(source);
  });

  test("appends one non-duplicate query", () => {
    let source = "all";
    const list = new MediaList(
      () => source,
      (value) => {
        source = value;
      },
    );

    list.appendMedium("screen");
    list.appendMedium("screen");
    list.appendMedium("print, speech");

    expect(source).toBe("all, screen");
  });

  test("deletes every query equal after parsing", () => {
    let source =
      "screen and (min-width: 480px), print, SCREEN and (min-width:480px)";
    const list = new MediaList(
      () => source,
      (value) => {
        source = value;
      },
    );

    list.deleteMedium("screen and (min-width:480px)");

    expect(source).toBe("print");
  });

  test("reports a missing medium without changing the list", () => {
    let source = "all";
    const list = new MediaList(
      () => source,
      (value) => {
        source = value;
      },
    );

    expect(() => {
      list.deleteMedium("screen");
    }).toThrow(expect.objectContaining({ name: "NotFoundError" }));
    expect(source).toBe("all");
  });
});

describe("CSSStyleSheet", () => {
  test("validates and initializes constructed stylesheet options", () => {
    const document = new DOMParser().parseFromString(
      "<base href='https://example.test/root/'>",
      "text/html",
    );
    const sheet = createConstructedCSSStyleSheet(document, {
      baseURL: "styles/main.css",
      media: "screen",
      disabled: true,
    });

    expect(sheet.baseURL).toBe("https://example.test/root/styles/main.css");
    expect(sheet.media.mediaText).toBe("screen");
    expect(sheet.disabled).toBe(true);
    expect(() =>
      createConstructedCSSStyleSheet(document, {
        baseURL: "https://user:password@example.test/style.css",
      }),
    ).toThrow(expect.objectContaining({ name: "NotAllowedError" }));
    expect(() =>
      createConstructedCSSStyleSheet(null, { baseURL: "relative.css" }),
    ).toThrow(expect.objectContaining({ name: "NotAllowedError" }));
  });

  test("starts with an empty stable rule list", () => {
    const sheet = new CSSStyleSheet();

    expect(sheet.ownerNode).toBeNull();
    expect(sheet.media).toBe(sheet.media);
    expect(sheet.media.mediaText).toBe("");
    expect(sheet.cssRules).toBe(sheet.cssRules);
    expect(sheet.rules).toBe(sheet.cssRules);
    expect(sheet.cssRules.length).toBe(0);
  });

  test("retains media for a constructed stylesheet", () => {
    const sheet = new CSSStyleSheet();

    sheet.media.mediaText = "screen, print";

    expect(sheet.media.mediaText).toBe("screen, print");
  });

  test("retains the constructor document and base URL", () => {
    const sheet = new CSSStyleSheet(null, null, "https://example.test/css/");

    expect(sheet.constructed).toBe(true);
    expect(sheet.constructorDocument).toBeNull();
    expect(sheet.baseURL).toBe("https://example.test/css/");
  });

  test("parses a media rule with its child rules", () => {
    const sheet = new CSSStyleSheet();

    sheet.insertRule("@media SCREEN { main { display: block } }");

    const rule = sheet.cssRules.item(0);
    expect(rule).toBeInstanceOf(CSSMediaRule);
    expect(rule).toBeInstanceOf(CSSConditionRule);
    expect(rule).toBeInstanceOf(CSSGroupingRule);
    if (!(rule instanceof CSSMediaRule)) {
      throw new Error("Expected a CSSMediaRule fixture");
    }
    expect(rule.type).toBe(CSSRule.MEDIA_RULE);
    expect(rule.media.mediaText).toBe("screen");
    expect(rule.conditionText).toBe("screen");
    expect(rule.cssRules).toBe(rule.cssRules);
    expect(rule.cssRules.length).toBe(1);
    expect(rule.cssRules.item(0)).toBeInstanceOf(CSSStyleRule);
    expect(rule.cssRules.item(0)?.parentRule).toBe(rule);
    expect(rule.cssRules.item(0)?.parentStyleSheet).toBe(sheet);
  });

  test("inserts and deletes media rule children", () => {
    const sheet = new CSSStyleSheet();
    sheet.insertRule("@media screen { main { display: block } }");
    const rule = sheet.cssRules.item(0);
    if (!(rule instanceof CSSMediaRule)) {
      throw new Error("Expected a CSSMediaRule fixture");
    }

    expect(rule.insertRule("aside { display: none }", 0)).toBe(0);
    const deleted = rule.cssRules.item(0);
    expect(deleted?.cssText).toBe("aside { display: none }");
    expect(rule.cssText).toContain("aside { display: none }");
    expect(() => rule.insertRule("@import url(example.css)", 0)).toThrow(
      expect.objectContaining({ name: "HierarchyRequestError" }),
    );

    rule.deleteRule(0);

    expect(rule.cssRules.length).toBe(1);
    expect(rule.cssRules.item(0)?.cssText).toBe("main { display: block }");
    expect(deleted?.parentStyleSheet).toBeNull();
    expect(deleted?.parentRule).toBeNull();
  });

  test("updates media text through the stable MediaList", () => {
    const sheet = new CSSStyleSheet();
    sheet.insertRule("@media SCREEN { main { display: block } }");
    const rule = sheet.cssRules.item(0);
    if (!(rule instanceof CSSMediaRule)) {
      throw new Error("Expected a CSSMediaRule fixture");
    }
    const media = rule.media;

    media.mediaText = "print, SPEECH";

    expect(rule.media).toBe(media);
    expect(rule.conditionText).toBe("print, speech");
    expect(rule.cssText).toBe(
      "@media print, speech { main { display: block } }",
    );
  });

  test("inserts a style rule at the requested index", () => {
    const sheet = new CSSStyleSheet();

    expect(sheet.insertRule("main { display: block }", 0)).toBe(0);
    expect(sheet.insertRule("aside { display: none }", 0)).toBe(0);

    const first = sheet.cssRules.item(0);
    const second = sheet.cssRules.item(1);
    expect(first).toBeInstanceOf(CSSStyleRule);
    expect(first?.cssText).toBe("aside { display: none }");
    expect(first?.parentStyleSheet).toBe(sheet);
    expect(second?.cssText).toBe("main { display: block }");
    expect(second?.parentStyleSheet).toBe(sheet);
  });

  test("keeps an inserted rule attached when its declaration changes", () => {
    const sheet = new CSSStyleSheet();
    sheet.insertRule("main { display: block }");
    const rule = sheet.cssRules.item(0);
    if (!(rule instanceof CSSStyleRule)) {
      throw new Error("Expected a CSSStyleRule fixture");
    }

    rule.style.setProperty("display", "none");

    expect(sheet.cssRules.item(0)).toBe(rule);
    expect(rule.cssText).toBe("main { display: none; }");
  });

  test("reparses owner text only after the owner text changes", () => {
    const document = new DOMParser().parseFromString(
      "<style>main{display:block}</style>",
      "text/html",
    );
    const owner = document.querySelector("style");
    if (owner === null) {
      throw new Error("Expected a style element fixture");
    }
    const sheet = styleSheetForElement(owner);
    if (sheet === null) {
      throw new Error("Expected an associated stylesheet fixture");
    }
    const rules = sheet.cssRules;
    const originalRule = rules.item(0);

    expect(sheet.cssRules.item(0)).toBe(originalRule);
    expect(sheet.cssRules.item(0)).toBe(originalRule);

    owner.textContent = "aside { display: none }";

    expect(sheet.cssRules).toBe(rules);
    expect(rules.item(0)?.cssText).toBe("aside { display: none }");
    expect(originalRule?.parentStyleSheet).toBeNull();

    const replacementRule = rules.item(0);
    if (!(replacementRule instanceof CSSStyleRule)) {
      throw new Error("Expected a CSSStyleRule fixture");
    }
    replacementRule.style.setProperty("display", "block");

    expect(owner.textContent).toBe("aside { display: block; }");
    expect(sheet.cssRules.item(0)).toBe(replacementRule);
  });

  test("inserts a rule at the beginning when the index is omitted", () => {
    const sheet = new CSSStyleSheet();

    sheet.insertRule("main { display: block }");
    expect(sheet.insertRule("aside { display: none }")).toBe(0);

    expect(sheet.cssRules.item(0)?.cssText).toBe("aside { display: none }");
  });

  test("adds a legacy rule at the end unless an index is provided", () => {
    const sheet = new CSSStyleSheet();

    expect(sheet.addRule("main", "display: block")).toBe(-1);
    expect(sheet.addRule("aside", "display: none", 0)).toBe(-1);
    expect(sheet.addRule()).toBe(-1);

    expect(sheet.cssRules.item(0)?.cssText).toBe("aside { display: none; }");
    expect(sheet.cssRules.item(1)?.cssText).toBe("main { display: block; }");
    expect(sheet.cssRules.item(2)?.cssText).toBe("undefined { }");
  });

  test("rejects invalid rule text", () => {
    const sheet = new CSSStyleSheet();

    expect(() => sheet.insertRule("invalid", 0)).toThrow(
      expect.objectContaining({ name: "SyntaxError" }),
    );
    expect(sheet.cssRules.length).toBe(0);
  });

  test("rejects an insertion index after the end of the list", () => {
    const sheet = new CSSStyleSheet();

    expect(() => sheet.insertRule("main { display: block }", 1)).toThrow(
      expect.objectContaining({ name: "IndexSizeError" }),
    );
    expect(sheet.cssRules.length).toBe(0);
  });

  test("enforces import and namespace rule order", () => {
    const sheet = new CSSStyleSheet();
    sheet.insertRule('@import url("base.css");');
    sheet.insertRule('@namespace svg url("http://www.w3.org/2000/svg");', 1);

    expect(() => sheet.insertRule("main { display: block }", 0)).toThrow(
      expect.objectContaining({ name: "HierarchyRequestError" }),
    );
    expect(() => sheet.insertRule('@import url("late.css");', 2)).toThrow(
      expect.objectContaining({ name: "HierarchyRequestError" }),
    );
    expect(() => sheet.insertRule("@namespace svg url(x)", 1)).toThrow(
      expect.objectContaining({ name: "SyntaxError" }),
    );
  });

  test("deletes the rule at the requested index", () => {
    const sheet = new CSSStyleSheet();
    sheet.insertRule("main { display: block }");
    sheet.insertRule("aside { display: none }", 1);
    const deleted = sheet.cssRules.item(0);

    sheet.deleteRule(0);

    expect(sheet.cssRules.length).toBe(1);
    expect(sheet.cssRules.item(0)?.cssText).toBe("aside { display: none }");
    expect(deleted?.parentStyleSheet).toBeNull();
  });

  test("replaces the rule list while preserving its identity", () => {
    const sheet = new CSSStyleSheet();
    sheet.insertRule("main { display: block }");
    const rules = sheet.cssRules;
    const oldRule = rules.item(0);

    sheet.replaceSync("aside { display: none } article { color: red }");

    expect(sheet.cssRules).toBe(rules);
    expect(rules.length).toBe(2);
    expect(rules.item(0)?.cssText).toBe("aside { display: none }");
    expect(rules.item(1)?.cssText).toBe("article { color: red }");
    expect(rules.item(0)?.parentStyleSheet).toBe(sheet);
    expect(oldRule?.parentStyleSheet).toBeNull();
  });

  test("removes import rules during replacement", () => {
    const sheet = new CSSStyleSheet();

    sheet.replaceSync(
      '@import url("first.css"); main { display: block } @import url("second.css"); aside { display: none }',
    );

    expect(Array.from(sheet.cssRules, (rule) => rule.cssText)).toEqual([
      "main { display: block }",
      "aside { display: none }",
    ]);
  });

  test("resolves asynchronous replacement with the same sheet", async () => {
    const sheet = new CSSStyleSheet();

    await expect(sheet.replace("main { display: block }")).resolves.toBe(sheet);
    expect(sheet.cssRules.item(0)?.cssText).toBe("main { display: block }");
  });

  test("rejects a deletion index outside the list", () => {
    const sheet = new CSSStyleSheet();

    expect(() => {
      sheet.deleteRule(0);
    }).toThrow(expect.objectContaining({ name: "IndexSizeError" }));
  });
});
