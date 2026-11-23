import { describe, expect, it } from "vitest";

import {
  parseCSSKeyframeRuleList,
  parseCSSRule,
  parseCSSRuleList,
  serializeCSSKeyframesName,
  serializeCSSPageSelector,
} from "../src/stylesheet.js";

describe("CSS stylesheet syntax", () => {
  it("parses style rules as data", () => {
    expect(parseCSSRule("main { color: red }")).toEqual({
      kind: "style",
      selector: "main",
      declarations: "color: red",
    });
  });

  it("parses import modifiers without creating a stylesheet object", () => {
    expect(
      parseCSSRule(
        '@import url("theme.css") layer(theme) supports(display: grid) screen;',
      ),
    ).toEqual({
      kind: "import",
      href: "theme.css",
      media: "screen",
      layerName: "theme",
      supportsText: "display: grid",
    });
  });

  it("parses nested rule blocks as data", () => {
    expect(
      parseCSSRuleList("@media screen { main { display: block } }"),
    ).toEqual([
      {
        kind: "group",
        name: "media",
        prelude: "screen",
        block: "main { display: block }",
      },
    ]);
  });

  it("parses keyframes without creating CSSOM objects", () => {
    expect(
      parseCSSKeyframeRuleList("from { opacity: 0 } to { opacity: 1 }"),
    ).toEqual([
      { keyText: "0%", declarations: "opacity: 0" },
      { keyText: "100%", declarations: "opacity: 1" },
    ]);
  });

  it("serializes keyframes names", () => {
    expect(serializeCSSKeyframesName("fade")).toBe("fade");
    expect(serializeCSSKeyframesName("default")).toBe('"default"');
    expect(serializeCSSKeyframesName("INITIAL")).toBe('"INITIAL"');
  });

  it("serializes page selectors", () => {
    expect(serializeCSSPageSelector("Named:First")).toBe("Named:first");
    expect(serializeCSSPageSelector(":LEFT, Chapter:Right:BLANK")).toBe(
      ":left, Chapter:right:blank",
    );
    expect(serializeCSSPageSelector("named:unknown")).toBeNull();
    expect(serializeCSSPageSelector("named,,other")).toBeNull();
  });

  it("normalizes page selectors while parsing rules", () => {
    expect(parseCSSRule("@page Named:First { margin: 1px }")).toEqual({
      kind: "page",
      selector: "Named:first",
      declarations: "margin: 1px",
    });
  });
});
