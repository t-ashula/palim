import { describe, expect, it } from "vitest";

import {
  functionGrammar,
  grammarKeywords,
  propertyGrammar,
  typeGrammar,
} from "../src/definitions.js";
import {
  definitionForProperty,
  matchCSSGrammar,
  tokenizeCSS,
} from "../src/index.js";

const resolver = {
  type: typeGrammar,
  property: propertyGrammar,
  function: functionGrammar,
};

describe("CSS tokenization", () => {
  it("normalizes input and preserves token source text", () => {
    expect(tokenizeCSS("name\r\n#id 12px 50%")).toEqual([
      { type: "ident", value: "name", raw: "name" },
      { type: "whitespace", raw: "\n" },
      { type: "hash", value: "id", id: true, raw: "#id" },
      { type: "whitespace", raw: " " },
      { type: "dimension", value: 12, unit: "px", raw: "12px" },
      { type: "whitespace", raw: " " },
      { type: "percentage", value: 50, raw: "50%" },
    ]);
  });

  it("removes comments and replaces null characters", () => {
    expect(tokenizeCSS("a/* hidden */\0b")).toEqual([
      { type: "ident", value: "a", raw: "a" },
      { type: "ident", value: "�b", raw: "�b" },
    ]);
  });

  it("matches property value syntax", () => {
    const width = definitionForProperty("width");
    expect(width).not.toBeNull();
    if (width === null) {
      return;
    }

    expect(
      matchCSSGrammar(width.grammar, tokenizeCSS("12px"), resolver),
    ).toEqual([{ kind: "dimension", value: 12, unit: "px" }]);
    expect(
      matchCSSGrammar(width.grammar, tokenizeCSS("-1px"), resolver),
    ).toBeNull();
  });

  it("collects keywords through type references", () => {
    expect(grammarKeywords("named-color")).toContain("rebeccapurple");
    expect(grammarKeywords("system-color")).toContain("canvastext");
  });
});
