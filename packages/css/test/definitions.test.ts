import { describe, expect, it } from "vitest";

import { definitionForProperty } from "../src/definitions.js";

describe("generated CSS definitions", () => {
  it("resolves aliases to their property definition", () => {
    expect(definitionForProperty("word-wrap")?.name).toBe("overflow-wrap");
  });

  it("retains shorthand relationships from Webref", () => {
    expect(definitionForProperty("margin")).toMatchObject({
      kind: "shorthand",
      longhands: ["margin-top", "margin-right", "margin-bottom", "margin-left"],
    });
  });
});
