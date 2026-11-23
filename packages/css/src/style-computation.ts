import { serializeCSSColor } from "./declarations.js";
import type { CSSLonghandProperty } from "./definitions.js";
import {
  CSS_LONGHAND_PROPERTIES,
  definitionForProperty,
} from "./definitions.js";
import type { CSSNumericToken } from "./math.js";
import { resolveCSSMathLength } from "./math.js";

export type CSSComputedProperty = CSSLonghandProperty;
export type CSSCustomProperty = `--${string}`;
export type CSSComputedValues = Readonly<
  Record<CSSComputedProperty, string> &
    Partial<Record<CSSCustomProperty, string>>
>;

export interface CSSCascadeCandidate {
  readonly name: string;
  readonly value: string;
  readonly important: boolean;
  readonly origin: 0 | 1 | 2;
  readonly specificity: readonly [number, number, number];
  readonly order: number;
}

export function selectCSSCascadeCandidate(
  candidates: Map<string, CSSCascadeCandidate>,
  candidate: CSSCascadeCandidate,
): void {
  const current = candidates.get(candidate.name);
  if (current === undefined || compareCandidate(current, candidate) <= 0) {
    candidates.set(candidate.name, candidate);
  }
}

export function cssSelectorSpecificity(
  selector: string,
): readonly [number, number, number] {
  const ids = selector.match(/#[\w-]+/gu)?.length ?? 0;
  const classes =
    selector.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+/gu)?.length ?? 0;
  const withoutSpecial = selector.replace(
    /#[\w-]+|\.[\w-]+|\[[^\]]+\]|::?[\w-]+(?:\([^)]*\))?/gu,
    " ",
  );
  const types =
    withoutSpecial
      .match(/(?:^|[\s>+~])(?:[a-zA-Z][\w-]*|\*)/gu)
      ?.filter((value) => !value.trim().endsWith("*")).length ?? 0;
  return [ids, classes, types];
}

export function parseCSSPseudoElement(
  value: string | null,
): string | null | undefined {
  if (value === null || value === "" || !value.startsWith(":")) {
    return null;
  }
  const decoded = decodeCSSIdentifierEscapes(value).toLowerCase();
  const simple = /^(:{1,2})([a-z][a-z0-9-]*)$/u.exec(decoded);
  if (simple !== null) {
    const colons = simple[1];
    const name = simple[2];
    if (name === undefined || colons === undefined) {
      return undefined;
    }
    if (name === "before" || name === "after") {
      return `::${name}`;
    }
    return colons === "::" && SUPPORTED_SIMPLE_PSEUDO_ELEMENTS.has(name)
      ? `::${name}`
      : undefined;
  }
  const functional =
    /^::(highlight|view-transition-(?:image-pair|group|old|new))\(\s*([a-z_][a-z0-9_-]*)\s*\)?$/u.exec(
      decoded,
    );
  if (functional === null) {
    return undefined;
  }
  const name = functional[1];
  const argument = functional[2];
  return name === undefined || argument === undefined
    ? undefined
    : `::${name}(${argument})`;
}

export function splitCSSPseudoSelector(selector: string): {
  readonly elementSelector: string;
  readonly pseudo: string | null | undefined;
} {
  const pseudoStart = selector.lastIndexOf(":");
  if (pseudoStart < 0) {
    return { elementSelector: selector, pseudo: null };
  }
  const firstColon =
    selector[pseudoStart - 1] === ":" ? pseudoStart - 1 : pseudoStart;
  return {
    elementSelector: selector.slice(0, firstColon).trim() || "*",
    pseudo: parseCSSPseudoElement(selector.slice(firstColon)),
  };
}

export function computeCSSValues(
  candidates: ReadonlyMap<string, CSSCascadeCandidate>,
  parent: CSSComputedValues | null,
): CSSComputedValues {
  const customProperties = resolveCustomProperties(candidates, parent);
  const values = { ...customProperties } as Partial<
    Record<CSSComputedProperty, string>
  > &
    Partial<Record<CSSCustomProperty, string>>;
  values.color = resolveValue(
    "color",
    substituteVariables(candidates.get("color")?.value, customProperties),
    parent,
    values,
  );
  for (const property of CSS_LONGHAND_PROPERTIES) {
    if (property === "color") {
      continue;
    }
    values[property] = resolveValue(
      property,
      substituteVariables(candidates.get(property)?.value, customProperties),
      parent,
      values,
    );
  }
  return Object.freeze(values) as CSSComputedValues;
}

const SUPPORTED_SIMPLE_PSEUDO_ELEMENTS = new Set([
  "after",
  "backdrop",
  "before",
  "checkmark",
  "file-selector-button",
  "grammar-error",
  "marker",
  "placeholder",
  "spelling-error",
  "view-transition",
]);

function decodeCSSIdentifierEscapes(value: string): string {
  return value.replace(
    /\\(?:([0-9a-fA-F]{1,6})[ \t\r\n\f]?|([^\r\n\f0-9a-fA-F]))/gu,
    (_match, hexadecimal: string | undefined, character: string | undefined) =>
      hexadecimal === undefined
        ? (character ?? "")
        : String.fromCodePoint(Number.parseInt(hexadecimal, 16)),
  );
}

function compareCandidate(
  left: CSSCascadeCandidate,
  right: CSSCascadeCandidate,
): number {
  if (left.important !== right.important) {
    return left.important ? 1 : -1;
  }
  if (left.origin !== right.origin) {
    return left.origin - right.origin;
  }
  for (let index = 0; index < 3; index += 1) {
    const difference =
      (left.specificity[index] ?? 0) - (right.specificity[index] ?? 0);
    if (difference !== 0) {
      return difference;
    }
  }
  return left.order - right.order;
}

function resolveCustomProperties(
  candidates: ReadonlyMap<string, CSSCascadeCandidate>,
  parent: CSSComputedValues | null,
): Readonly<Partial<Record<CSSCustomProperty, string>>> {
  const result: Partial<Record<CSSCustomProperty, string>> = {};
  if (parent !== null) {
    for (const [name, value] of Object.entries(parent)) {
      if (name.startsWith("--")) {
        result[name as CSSCustomProperty] = value;
      }
    }
  }
  for (const [name, candidate] of candidates) {
    if (name.startsWith("--")) {
      result[name as CSSCustomProperty] = candidate.value;
    }
  }
  const resolved: Partial<Record<CSSCustomProperty, string>> = {};
  for (const name of Object.keys(result) as CSSCustomProperty[]) {
    const value = resolveCustomProperty(name, result, new Set());
    if (value !== undefined) {
      resolved[name] = value;
    }
  }
  return resolved;
}

function resolveCustomProperty(
  name: CSSCustomProperty,
  properties: Readonly<Partial<Record<CSSCustomProperty, string>>>,
  resolving: ReadonlySet<CSSCustomProperty>,
): string | undefined {
  if (resolving.has(name)) {
    return undefined;
  }
  const value = properties[name];
  if (value === undefined) {
    return undefined;
  }
  const next = new Set(resolving);
  next.add(name);
  return substituteVariables(value, properties, next);
}

function substituteVariables(
  value: string | undefined,
  customProperties: Readonly<Partial<Record<CSSCustomProperty, string>>>,
  resolving: ReadonlySet<CSSCustomProperty> = new Set(),
): string | undefined {
  if (!value?.includes("var(")) {
    return value;
  }
  const invalid = "\0";
  const result = value.replace(
    /var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\)/gu,
    (_match, name: string, fallback: string | undefined) =>
      (
        resolveCustomProperty(
          name as CSSCustomProperty,
          customProperties,
          resolving,
        ) ?? fallback
      )?.trim() ?? invalid,
  );
  return result.includes(invalid) ? undefined : result;
}

function resolveValue(
  property: CSSComputedProperty,
  specified: string | undefined,
  parent: CSSComputedValues | null,
  resolved: Readonly<Partial<Record<CSSComputedProperty, string>>>,
): string {
  const definition = definitionForProperty(property);
  if (definition?.kind !== "longhand") {
    throw new Error(`Missing CSS property definition for ${property}`);
  }
  if (
    specified === "inherit" ||
    (specified === "unset" && definition.inherited)
  ) {
    return (
      parent?.[property] ??
      computedValue(property, definition.initialText, parent, resolved)
    );
  }
  const cascaded =
    specified === undefined ||
    specified === "initial" ||
    specified === "revert" ||
    specified === "revert-layer" ||
    specified === "unset"
      ? definition.inherited
        ? (parent?.[property] ?? definition.initialText)
        : definition.initialText
      : specified;
  return computedValue(property, cascaded, parent, resolved);
}

function computedValue(
  property: CSSComputedProperty,
  value: string,
  parent: CSSComputedValues | null,
  resolved: Readonly<Partial<Record<CSSComputedProperty, string>>>,
): string {
  const specified =
    property === "font-size" && value === "medium" ? "16px" : value;
  if (property === "color" || property === "background-color") {
    const currentColor =
      property === "color"
        ? (parent?.color ?? "rgb(0, 0, 0)")
        : (resolved.color ?? parent?.color ?? "rgb(0, 0, 0)");
    return serializeCSSColor(specified, currentColor);
  }
  if (property.endsWith("-color")) {
    if (
      (property === "caret-color" || property === "outline-color") &&
      specified === "auto"
    ) {
      return resolved.color ?? parent?.color ?? "rgb(0, 0, 0)";
    }
    return serializeCSSColor(
      specified,
      resolved.color ?? parent?.color ?? "rgb(0, 0, 0)",
    );
  }
  if (property === "font-size") {
    return computedMathLength(
      specified,
      parent?.["font-size"] ?? "16px",
      numericPixels(parent?.["font-size"] ?? "16px") ?? 16,
    );
  }
  if (property === "line-height" && /^\d+(?:\.\d+)?%$/u.test(specified)) {
    const fontSize = numericPixels(resolved["font-size"] ?? "16px") ?? 16;
    return `${String((Number.parseFloat(specified) / 100) * fontSize)}px`;
  }
  if (property === "line-height" && /^\d+(?:\.\d+)?$/u.test(specified)) {
    const fontSize = numericPixels(resolved["font-size"] ?? "16px") ?? 16;
    return `${String(Number(specified) * fontSize)}px`;
  }
  if (property.endsWith("-width")) {
    const keyword = { thin: "1px", medium: "3px", thick: "5px" }[specified];
    if (keyword !== undefined) {
      return keyword;
    }
  }
  return computedMathLength(
    specified,
    parent?.["font-size"] ?? "16px",
    numericPixels(parent?.[property] ?? "") ?? undefined,
  );
}

function computedMathLength(
  value: string,
  inheritedFontSize: string,
  percentageBasis?: number,
): string {
  const fontSize = numericPixels(inheritedFontSize) ?? 16;
  const resolved = resolveCSSMathLength(value, (token) =>
    resolveLengthToken(token, fontSize, percentageBasis),
  );
  return resolved === null
    ? computedLength(value, inheritedFontSize)
    : `${String(resolved)}px`;
}

function resolveLengthToken(
  token: CSSNumericToken,
  fontSize: number,
  percentageBasis: number | undefined,
) {
  if (token.type === "number") {
    return { type: "number" as const, value: token.value };
  }
  if (token.type === "percentage") {
    return {
      type: "length" as const,
      value:
        percentageBasis === undefined
          ? null
          : (token.value / 100) * percentageBasis,
    };
  }
  const unit = token.unit.toLowerCase();
  const factor =
    unit === "px" ? 1 : unit === "rem" ? 16 : unit === "em" ? fontSize : null;
  return {
    type: "length" as const,
    value: factor === null ? null : token.value * factor,
  };
}

function computedLength(value: string, inheritedFontSize: string): string {
  const match = /^(-?\d+(?:\.\d+)?)(px|em|rem)$/u.exec(value);
  if (match === null) {
    return value.replace(
      /(-?\d+(?:\.\d+)?)(em|rem)\b/gu,
      (_match, number: string, unit: string) => {
        const basis =
          unit === "rem" ? 16 : (numericPixels(inheritedFontSize) ?? 16);
        return `${String(Number(number) * basis)}px`;
      },
    );
  }
  const number = Number(match[1]);
  const unit = match[2];
  if (unit === "px") {
    return `${String(number)}px`;
  }
  const basis = unit === "rem" ? 16 : (numericPixels(inheritedFontSize) ?? 16);
  return `${String(number * basis)}px`;
}

function numericPixels(value: string): number | null {
  const match = /^(-?\d+(?:\.\d+)?)px$/u.exec(value);
  return match === null ? null : Number(match[1]);
}
