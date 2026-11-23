import { describe, expect, it } from "vitest";

import {
  cssDeclarationValue,
  parseCSSDeclarations,
  removeCSSDeclaration,
  serializeCSSDeclarations,
  setCSSDeclaration,
} from "../src/declarations.js";

describe("CSS declarations", () => {
  it("parses declaration order and priority", () => {
    expect(parseCSSDeclarations("color: red; width: 10px !important")).toEqual([
      { name: "color", value: "red", important: false },
      { name: "width", value: "10px", important: true },
    ]);
  });

  it("keeps an important declaration over a later normal declaration", () => {
    expect(
      serializeCSSDeclarations(
        parseCSSDeclarations("color: red !important; color: blue"),
      ),
    ).toBe("color: red !important;");
  });

  it("sets and reads shorthand declarations through their longhands", () => {
    const declarations = setCSSDeclaration([], "margin", "1px 2px", false);
    expect(cssDeclarationValue(declarations, "margin")?.value).toBe("1px 2px");
    expect(serializeCSSDeclarations(declarations)).toBe("margin: 1px 2px;");
  });

  it("removes all longhands represented by a shorthand", () => {
    const declarations = setCSSDeclaration([], "padding", "1px 2px", false);
    expect(removeCSSDeclaration(declarations, "padding")).toEqual({
      declarations: [],
      value: "1px 2px",
    });
  });
});
