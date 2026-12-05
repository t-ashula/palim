import { describe, expect, it } from "vitest";

import { parseCSSDeclarations } from "../src/declarations.js";
import type { CSSCascadeCandidate } from "../src/style-computation.js";
import {
  computeCSSValues,
  cssSelectorSpecificity,
  selectCSSCascadeCandidate,
} from "../src/style-computation.js";

function candidate(
  name: string,
  value: string,
  overrides: Partial<CSSCascadeCandidate> = {},
): CSSCascadeCandidate {
  return {
    name,
    value,
    important: false,
    origin: 1,
    specificity: [0, 0, 0],
    order: 0,
    ...overrides,
  };
}

describe("CSS style computation", () => {
  it("expands a deferred shorthand after substituting its custom property", () => {
    const declarations = parseCSSDeclarations(
      "--spacing: 2px 3px; margin: var(--spacing); margin-left: 4px",
    );
    const candidates = new Map(
      declarations.map((declaration) => [
        declaration.name,
        candidate(declaration.name, declaration.value, declaration),
      ]),
    );
    const computed = computeCSSValues(candidates, null);
    expect(computed["margin-top"]).toBe("2px");
    expect(computed["margin-right"]).toBe("3px");
    expect(computed["margin-left"]).toBe("4px");
  });

  it("computes selector specificity without a DOM object", () => {
    expect(cssSelectorSpecificity("main.notice#selected")).toEqual([1, 1, 1]);
  });

  it("selects a cascade winner from candidate data", () => {
    const candidates = new Map<string, CSSCascadeCandidate>();
    selectCSSCascadeCandidate(candidates, candidate("color", "red"));
    selectCSSCascadeCandidate(
      candidates,
      candidate("color", "blue", { specificity: [0, 1, 0] }),
    );
    expect(candidates.get("color")?.value).toBe("blue");
  });

  it("computes inheritance and custom properties without a DOM object", () => {
    const parent = computeCSSValues(
      new Map([
        ["color", candidate("color", "red")],
        ["--spacing", candidate("--spacing", "2em")],
      ]),
      null,
    );
    const child = computeCSSValues(
      new Map([["margin-left", candidate("margin-left", "var(--spacing)")]]),
      parent,
    );
    expect(child.color).toBe("rgb(255, 0, 0)");
    expect(child["margin-left"]).toBe("32px");
  });

  it("keeps layout-dependent values in computed values", () => {
    const values = computeCSSValues(
      new Map([
        ["width", candidate("width", "50%")],
        ["min-width", candidate("min-width", "auto")],
      ]),
      null,
    );
    expect(values.width).toBe("50%");
    expect(values["min-width"]).toBe("auto");
  });

  it("orders standard properties before vendor-prefixed properties", () => {
    const names = Object.keys(computeCSSValues(new Map(), null));
    const expected = [...names].sort((left, right) => {
      if (left.startsWith("-") !== right.startsWith("-")) {
        return left.startsWith("-") ? 1 : -1;
      }
      return left < right ? -1 : left > right ? 1 : 0;
    });
    expect(names).toEqual(expected);
  });
});
