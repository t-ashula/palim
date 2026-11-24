import { describe, expect, it } from "vitest";

import {
  parseCSSSelectors,
  serializeCSSSelectorList,
  splitCSSPseudoSelector,
} from "../src/selectors.js";

describe("CSS selectors", () => {
  it("parses selector syntax without DOM objects", () => {
    expect(parseCSSSelectors("main > .notice:first-child")).toEqual([
      {
        compounds: [
          {
            selectors: [
              { kind: "type", name: "main", namespace: "unspecified" },
            ],
          },
          {
            selectors: [
              { kind: "class", value: "notice" },
              { kind: "pseudo-class", name: "first-child" },
            ],
          },
        ],
        combinators: ["child"],
        leading: null,
      },
    ]);
  });

  it("rejects invalid selector syntax", () => {
    expect(() => parseCSSSelectors("main,,aside")).toThrow(SyntaxError);
  });

  it("resolves declared namespace prefixes and default namespaces", () => {
    const namespaces = new Map([
      ["", "http://www.w3.org/1999/xhtml"],
      ["svg", "http://www.w3.org/2000/svg"],
    ]);

    expect(
      parseCSSSelectors("svg|*.icon", namespaces)[0]?.compounds[0]?.selectors,
    ).toEqual([
      {
        kind: "universal",
        namespace: { uri: "http://www.w3.org/2000/svg" },
      },
      { kind: "class", value: "icon" },
    ]);
    expect(
      parseCSSSelectors(".icon", namespaces)[0]?.compounds[0]?.selectors,
    ).toEqual([
      {
        kind: "universal",
        namespace: { uri: "http://www.w3.org/1999/xhtml" },
      },
      { kind: "class", value: "icon" },
    ]);
    expect(() => parseCSSSelectors("math|*", namespaces)).toThrow(SyntaxError);
  });

  it("serializes selector lists for CSSOM", () => {
    expect(serializeCSSSelectorList(" span  div  ")).toBe("span div");
    expect(serializeCSSSelectorList("*|div, *:not(:active)")).toBe(
      "div, :not(:active)",
    );
    expect(serializeCSSSelectorList("[|lang]")).toBe("[lang]");
    expect(serializeCSSSelectorList(":before")).toBe("::before");
  });

  it("separates pseudo-elements from element selectors", () => {
    expect(splitCSSPseudoSelector("main::before")).toEqual({
      elementSelector: "main",
      pseudo: "::before",
    });
  });
});
