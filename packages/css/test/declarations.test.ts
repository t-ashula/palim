import { describe, expect, it } from "vitest";

import {
  cssDeclarationValue,
  parseCSSDeclarations,
  removeCSSDeclaration,
  serializeCSSDeclarations,
  setCSSDeclaration,
} from "../src/declarations.js";

describe("CSS declarations", () => {
  it("reconstructs font from expanded longhands", () => {
    const declarations = parseCSSDeclarations("font: 10px/1 Ahem");
    expect(cssDeclarationValue(declarations, "font")?.value).toBe(
      "10px / 1 Ahem",
    );
    expect(serializeCSSDeclarations(declarations)).toBe("font: 10px / 1 Ahem;");
  });

  it("requires border-image reset values when serializing border", () => {
    const declarations = parseCSSDeclarations("border: 1px solid black");
    expect(serializeCSSDeclarations(declarations)).toBe(
      "border: 1px solid black;",
    );
    const changed = setCSSDeclaration(
      declarations,
      "border-image-slice",
      "20%",
      false,
    );
    expect(cssDeclarationValue(changed, "border")).toBeNull();
  });

  it("exposes a pending shorthand only while all of its longhands share it", () => {
    const declarations = parseCSSDeclarations("border: 1px solid var(--color)");
    expect(cssDeclarationValue(declarations, "border")?.value).toBe(
      "1px solid var(--color)",
    );
    expect(cssDeclarationValue(declarations, "border-width")).toBeNull();
    expect(serializeCSSDeclarations(declarations)).toBe(
      "border: 1px solid var(--color);",
    );
    const changed = setCSSDeclaration(
      declarations,
      "border-width",
      "2px",
      false,
    );
    expect(cssDeclarationValue(changed, "border")).toBeNull();
    expect(cssDeclarationValue(changed, "border-width")?.value).toBe("2px");
  });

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

  it("expands the white-space shorthand", () => {
    expect(parseCSSDeclarations("white-space: pre")).toEqual([
      { name: "white-space-collapse", value: "preserve", important: false },
      { name: "text-wrap-mode", value: "nowrap", important: false },
    ]);
  });

  it("removes all longhands represented by a shorthand", () => {
    const declarations = setCSSDeclaration([], "padding", "1px 2px", false);
    expect(removeCSSDeclaration(declarations, "padding")).toEqual({
      declarations: [],
      value: "1px 2px",
    });
  });

  it("reads a nested shorthand from declarations set by all", () => {
    const declarations = setCSSDeclaration([], "all", "revert", false);
    expect(cssDeclarationValue(declarations, "font")?.value).toBe("revert");
  });

  it("serializes all around custom properties and excluded longhands", () => {
    const declarations = parseCSSDeclarations(
      "--a: a; all: inherit; --b: b; direction: rtl; unicode-bidi: plaintext",
    );
    expect(serializeCSSDeclarations(declarations)).toBe(
      "--a: a; all: inherit; --b: b; direction: rtl; unicode-bidi: plaintext;",
    );
  });

  it.each([
    ["repeat", "repeat"],
    ["repeat-x", "repeat-x"],
    ["repeat-y", "repeat-y"],
    ["repeat repeat", "repeat"],
    ["space space", "space"],
    ["round round", "round"],
    ["no-repeat no-repeat", "no-repeat"],
    ["repeat no-repeat", "repeat-x"],
    ["no-repeat repeat", "repeat-y"],
    ["space round", "space round"],
    ["repeat repeat, no-repeat repeat", "repeat, repeat-y"],
  ])("serializes background-repeat %s as %s", (input, expected) => {
    const declarations = parseCSSDeclarations(`background-repeat: ${input}`);
    expect(cssDeclarationValue(declarations, "background-repeat")?.value).toBe(
      expected,
    );
    expect(serializeCSSDeclarations(declarations)).toBe(
      `background-repeat: ${expected};`,
    );
  });
});
