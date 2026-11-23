import type { Document, Element } from "@palim/core";
import { DOMParser } from "@palim/core";
import { updateDocumentLayout } from "@palim/layout";
import { expect, test } from "vitest";

import { resolvedStyle } from "../src/resolved-style.js";

test("returns layout widths and auto margins as resolved pixel values", () => {
  const document = parse(
    '<main style="display: block; width: 200px"><div style="display: block; width: 50%; height: 20px; margin: auto"></div></main>',
  );
  updateDocumentLayout(document, { width: 400, height: 300 });

  const style = resolvedStyle(required(document, "div"));

  expect(style.width).toBe("100px");
  expect(style.height).toBe("20px");
  expect(style["margin-left"]).toBe("50px");
  expect(style["margin-right"]).toBe("50px");
});

test("resolves the auto opposite inset for relative positioning", () => {
  const document = parse(
    '<main style="display: block; width: 200px; height: 100px"><div style="display: block; position: relative; left: 25%; top: 50%"></div></main>',
  );
  updateDocumentLayout(document, { width: 400, height: 300 });

  const style = resolvedStyle(required(document, "div"));

  expect(style.left).toBe("50px");
  expect(style.right).toBe("-50px");
  expect(style.top).toBe("50px");
  expect(style.bottom).toBe("-50px");
});

test("preserves an auto opposite inset for absolute positioning", () => {
  const document = parse(
    '<main style="display: block; width: 200px; height: 100px"><div style="display: block; position: absolute; left: 25%; top: 50%"></div></main>',
  );
  updateDocumentLayout(document, { width: 400, height: 300 });

  const style = resolvedStyle(required(document, "div"));

  expect(style.left).toBe("50px");
  expect(style.right).toBe("auto");
  expect(style.top).toBe("50px");
  expect(style.bottom).toBe("auto");
});

test.each([
  '<span style="width: 10%; min-width: 10px; max-width: 50px"></span>',
  '<div style="display: none; width: 10%; min-width: 10px; max-width: 50px"></div>',
  '<div style="display: contents; width: 10%; min-width: 10px; max-width: 50px"></div>',
])("keeps computed box sizes when no used box size is exposed", (source) => {
  const document = parse(source);
  updateDocumentLayout(document, { width: 400, height: 300 });

  const style = resolvedStyle(required(document, "span, div"));

  expect(style.width).toBe("10%");
});

function parse(source: string): Document {
  return new DOMParser().parseFromString(source, "text/html");
}

function required(document: Document, selector: string): Element {
  const element = document.querySelector(selector);
  if (element === null) {
    throw new TypeError(`Missing ${selector}`);
  }
  return element;
}
