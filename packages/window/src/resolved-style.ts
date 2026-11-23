import type { CSSComputedValues, Element } from "@palim/core";
import { computedStyle } from "@palim/core";
import { documentLayout } from "@palim/layout";

export function resolvedStyle(
  element: Element,
  pseudoElement: string | null = null,
): CSSComputedValues {
  const computed = computedStyle(element, pseudoElement);
  if (pseudoElement !== null || Object.keys(computed).length === 0) {
    return computed;
  }
  const document = element.ownerDocument;
  if (document === null) {
    return computed;
  }
  const layout = documentLayout(document);
  if (layout === null) {
    return computed;
  }
  const used = layout.usedValues(element);
  if (used === null) {
    return computed;
  }
  const values = { ...computed } as Record<string, string>;
  if (hasResolvedBoxSize(element, computed.display)) {
    values.width = pixels(used.width);
    values.height = pixels(used.height);
  }
  values["margin-top"] = pixels(used.marginTop);
  values["margin-right"] = pixels(used.marginRight);
  values["margin-bottom"] = pixels(used.marginBottom);
  values["margin-left"] = pixels(used.marginLeft);
  for (const name of ["top", "right", "bottom", "left"] as const) {
    const value = used[name];
    if (value !== null) {
      values[name] = pixels(value);
    }
  }
  return Object.freeze(values) as CSSComputedValues;
}

function hasResolvedBoxSize(element: Element, display: string): boolean {
  if (display === "none" || display === "contents") {
    return false;
  }
  return display !== "inline" || replacedElementNames.has(element.localName);
}

const replacedElementNames = new Set([
  "audio",
  "canvas",
  "embed",
  "iframe",
  "img",
  "input",
  "object",
  "video",
]);

function pixels(value: number): string {
  return `${String(Object.is(value, -0) ? 0 : value)}px`;
}
