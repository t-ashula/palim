import { describe, expect, it } from "vitest";

import {
  parseCSSKeyframeRuleList,
  parseCSSRule,
  parseCSSRuleList,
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
});
