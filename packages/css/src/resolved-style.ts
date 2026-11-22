import type { Element } from "@palim/core";

import type { ComputedStyle } from "./computed-style.js";
import { computedStyle } from "./computed-style.js";
import { documentLayout } from "./layout.js";

export function resolvedStyle(
  element: Element,
  pseudoElement: string | null = null,
): ComputedStyle {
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
  values.width = pixels(used.width);
  values.height = pixels(used.height);
  values["margin-top"] = pixels(used.marginTop);
  values["margin-right"] = pixels(used.marginRight);
  values["margin-bottom"] = pixels(used.marginBottom);
  values["margin-left"] = pixels(used.marginLeft);
  resolveInsets(element, values, layout);
  return Object.freeze(values) as ComputedStyle;
}

function resolveInsets(
  element: Element,
  values: Record<string, string>,
  layout: NonNullable<ReturnType<typeof documentLayout>>,
): void {
  const parent = element.parentElement;
  const containing = parent === null ? null : layout.usedValues(parent);
  const horizontalBasis = containing?.width;
  const verticalBasis = containing?.height;
  const left = resolvedInset(values.left ?? "auto", horizontalBasis);
  const right = resolvedInset(values.right ?? "auto", horizontalBasis);
  const top = resolvedInset(values.top ?? "auto", verticalBasis);
  const bottom = resolvedInset(values.bottom ?? "auto", verticalBasis);
  const position = values.position;
  const resolvesAutoOpposite = position === "relative" || position === "sticky";
  assignInsetPair(values, "left", "right", left, right, resolvesAutoOpposite);
  assignInsetPair(values, "top", "bottom", top, bottom, resolvesAutoOpposite);
}

function assignInsetPair(
  values: Record<string, string>,
  startName: "left" | "top",
  endName: "right" | "bottom",
  start: number | null,
  end: number | null,
  resolvesAutoOpposite: boolean,
): void {
  if (start !== null) {
    values[startName] = pixels(start);
    if (end !== null) {
      values[endName] = pixels(end);
    } else if (resolvesAutoOpposite) {
      values[endName] = pixels(-start);
    }
  } else if (end !== null) {
    if (resolvesAutoOpposite) {
      values[startName] = pixels(-end);
    }
    values[endName] = pixels(end);
  }
}

function resolvedInset(value: string, percentageBasis?: number): number | null {
  if (value === "0") {
    return 0;
  }
  const length = /^(-?(?:\d+|\d*\.\d+))px$/u.exec(value)?.[1];
  if (length !== undefined) {
    return Number(length);
  }
  const percentage = /^(-?(?:\d+|\d*\.\d+))%$/u.exec(value)?.[1];
  return percentage === undefined || percentageBasis === undefined
    ? null
    : (Number(percentage) / 100) * percentageBasis;
}

function pixels(value: number): string {
  return `${String(Object.is(value, -0) ? 0 : value)}px`;
}
