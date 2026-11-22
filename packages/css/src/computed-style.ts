import type {
  CSSLonghandProperty,
  CSSNumericToken,
  CSSRule,
  Document,
  Element,
} from "@palim/core";
import {
  CSS_LONGHAND_PROPERTIES,
  CSS_SYSTEM_COLOR_KEYWORDS,
  CSSLayerBlockRule,
  CSSMediaRule,
  CSSStyleRule,
  Document as DOMDocument,
  resolveCSSMathLength,
  serializeCSSColor,
  ShadowRoot,
} from "@palim/core";

import { CSS_PROPERTY_DEFINITIONS } from "./property-definitions.js";

export type CSSComputedProperty = CSSLonghandProperty;
type CSSCustomProperty = `--${string}`;
type CustomProperties = Partial<Record<CSSCustomProperty, string>>;
type ResolvedStyleValues = Partial<Record<CSSComputedProperty, string>>;

export type ComputedStyle = Readonly<
  Record<CSSComputedProperty, string> & CustomProperties
>;

interface Declaration {
  readonly name: string;
  readonly value: string;
  readonly important: boolean;
}

interface Candidate extends Declaration {
  readonly origin: 0 | 1 | 2;
  readonly specificity: readonly [number, number, number];
  readonly order: number;
}

interface StyleRule {
  readonly selectors: readonly string[];
  readonly declarations: readonly Declaration[];
  readonly order: number;
}

const COMPUTED_PROPERTIES = CSS_LONGHAND_PROPERTIES.filter(
  (property) => property !== "src",
);

const BLOCK_ELEMENTS = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "body",
  "div",
  "dl",
  "fieldset",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "html",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "ul",
]);

const HIDDEN_ELEMENTS = new Set(["head", "link", "meta", "script", "style"]);

export function computedStyle(
  element: Element,
  pseudoElement: string | null = null,
): ComputedStyle {
  if (!element.isConnected) {
    return Object.freeze({}) as ComputedStyle;
  }
  const pseudo = parsePseudoElement(pseudoElement);
  if (pseudo === undefined) {
    return Object.freeze({}) as ComputedStyle;
  }
  const parentStyle = parentComputedStyle(element, pseudo);
  const candidates = new Map<string, Candidate>();
  let order = 0;
  for (const declaration of userAgentDeclarations(element, pseudo)) {
    selectCandidate(candidates, {
      ...declaration,
      origin: 0,
      specificity: [0, 0, 0],
      order,
    });
    order += 1;
  }
  const root = element.getRootNode();
  if (root instanceof DOMDocument || root instanceof ShadowRoot) {
    for (const rule of rootRules(root)) {
      for (const selector of rule.selectors) {
        if (!selectorMatches(element, selector, pseudo)) {
          continue;
        }
        const specificity = selectorSpecificity(selector);
        for (const declaration of rule.declarations) {
          selectCandidate(candidates, {
            ...declaration,
            origin: 1,
            specificity,
            order: rule.order,
          });
        }
      }
    }
  }
  if (pseudo === null) {
    for (const declaration of declarationsForElement(element)) {
      selectCandidate(candidates, {
        ...declaration,
        origin: 2,
        specificity: [1, 0, 0],
        order,
      });
      order += 1;
    }
  }
  const customProperties = resolveCustomProperties(candidates, parentStyle);
  const values = { ...customProperties } as ResolvedStyleValues &
    CustomProperties;
  values.color = resolveValue(
    "color",
    substituteVariables(candidates.get("color")?.value, customProperties),
    parentStyle,
    values,
  );
  for (const property of COMPUTED_PROPERTIES) {
    if (property === "color") {
      continue;
    }
    values[property] = resolveValue(
      property,
      substituteVariables(candidates.get(property)?.value, customProperties),
      parentStyle,
      values,
    );
  }
  if (
    pseudo !== null &&
    parentStyle?.display === "flex" &&
    values.display === "inline"
  ) {
    values.display = "block";
  }
  const result = Object.freeze(values);
  return result as ComputedStyle;
}

function declarationsForElement(element: Element): readonly Declaration[] {
  const style = "style" in element ? element.style : undefined;
  if (
    style === undefined ||
    typeof style !== "object" ||
    style === null ||
    !("length" in style) ||
    !("item" in style) ||
    !("getPropertyValue" in style) ||
    !("getPropertyPriority" in style)
  ) {
    return [];
  }
  const declaration = style as {
    readonly length: number;
    readonly item: (index: number) => string;
    readonly getPropertyValue: (name: string) => string;
    readonly getPropertyPriority: (name: string) => string;
  };
  const declarations: Declaration[] = [];
  for (let index = 0; index < declaration.length; index += 1) {
    const name = declaration.item(index);
    if (name === "") {
      continue;
    }
    declarations.push({
      name,
      value: declaration.getPropertyValue(name),
      important: declaration.getPropertyPriority(name) === "important",
    });
  }
  return declarations;
}

export function invalidateComputedStyles(document: Document): void {
  Object(document);
}

function userAgentDeclarations(
  element: Element,
  pseudo: string | null,
): readonly Declaration[] {
  if (pseudo !== null) {
    return [{ name: "display", value: "inline", important: false }];
  }
  const localName = element.localName;
  const display = HIDDEN_ELEMENTS.has(localName)
    ? "none"
    : BLOCK_ELEMENTS.has(localName)
      ? "block"
      : "inline";
  return [{ name: "display", value: display, important: false }];
}

function parentComputedStyle(
  element: Element,
  pseudo: string | null,
): ComputedStyle | null {
  if (pseudo !== null) {
    return computedStyle(element);
  }
  if (element.parentElement !== null) {
    return computedStyle(element.parentElement);
  }
  const root = element.getRootNode();
  return root instanceof ShadowRoot ? computedStyle(root.host) : null;
}

function parsePseudoElement(value: string | null): string | null | undefined {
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
    if (colons === "::" && SUPPORTED_SIMPLE_PSEUDO_ELEMENTS.has(name)) {
      return `::${name}`;
    }
    return undefined;
  }
  const functional =
    /^::(highlight|view-transition-(?:image-pair|group|old|new))\(\s*([a-z_][a-z0-9_-]*)\s*\)?$/u.exec(
      decoded,
    );
  if (functional !== null) {
    const name = functional[1];
    const argument = functional[2];
    return name === undefined || argument === undefined
      ? undefined
      : `::${name}(${argument})`;
  }
  return undefined;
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

function selectorMatches(
  element: Element,
  selector: string,
  pseudo: string | null,
): boolean {
  const parsed = splitPseudoSelector(selector);
  if (parsed.pseudo !== pseudo) {
    return false;
  }
  try {
    return element.matches(parsed.elementSelector);
  } catch {
    return false;
  }
}

function splitPseudoSelector(selector: string): {
  readonly elementSelector: string;
  readonly pseudo: string | null | undefined;
} {
  const pseudoStart = selector.lastIndexOf(":");
  if (pseudoStart < 0) {
    return { elementSelector: selector, pseudo: null };
  }
  const firstColon =
    selector[pseudoStart - 1] === ":" ? pseudoStart - 1 : pseudoStart;
  const candidate = selector.slice(firstColon);
  const pseudo = parsePseudoElement(candidate);
  return {
    elementSelector: selector.slice(0, firstColon).trim() || "*",
    pseudo,
  };
}

function rootRules(root: DOMDocument | ShadowRoot): readonly StyleRule[] {
  const rules: StyleRule[] = [];
  let order = 0;
  const treeSheets = [...root.styleSheets];
  const preferredTitle = treeSheets.find(
    (sheet) => sheet.title !== null,
  )?.title;
  const activeTreeSheets = treeSheets.filter(
    (sheet) =>
      sheet.title === null ||
      preferredTitle === undefined ||
      sheet.title === preferredTitle,
  );
  for (const sheet of [...activeTreeSheets, ...root.adoptedStyleSheets]) {
    if (sheet.disabled) {
      continue;
    }
    for (const cssRule of descendantStyleRules(
      sheet.rulesForStyleComputation(),
    )) {
      const selectors = cssRule.selectorText
        .split(",")
        .map((selector) => selector.trim())
        .filter(Boolean);
      const declarations = declarationsForStyleRule(cssRule);
      if (selectors.length > 0) {
        rules.push({ selectors, declarations, order });
      }
      order += 1;
    }
  }
  return rules;
}

function descendantStyleRules(
  rules: Iterable<CSSRule>,
): readonly CSSStyleRule[] {
  const result: CSSStyleRule[] = [];
  for (const rule of rules) {
    if (rule instanceof CSSStyleRule) {
      result.push(rule);
    } else if (rule instanceof CSSLayerBlockRule) {
      result.push(...descendantStyleRules(rule.cssRules));
    } else if (
      rule instanceof CSSMediaRule &&
      mediaConditionApplies(rule.conditionText)
    ) {
      result.push(...descendantStyleRules(rule.cssRules));
    }
  }
  return result;
}

function mediaConditionApplies(condition: string): boolean {
  return condition.split(",").some((query) => {
    const normalized = query.trim().toLowerCase();
    return normalized === "all" || normalized === "screen";
  });
}

function declarationsForStyleRule(rule: CSSStyleRule): readonly Declaration[] {
  const declarations: Declaration[] = [];
  for (let index = 0; index < rule.style.length; index += 1) {
    const name = rule.style.item(index);
    if (name === "") {
      continue;
    }
    const value = rule.style.getPropertyValue(name);
    declarations.push({
      name:
        name === "background" && isColorValue(value)
          ? "background-color"
          : name,
      value,
      important: rule.style.getPropertyPriority(name) === "important",
    });
  }
  return declarations;
}

function selectCandidate(
  candidates: Map<string, Candidate>,
  candidate: Candidate,
): void {
  const current = candidates.get(candidate.name);
  if (current === undefined || compareCandidate(current, candidate) <= 0) {
    candidates.set(candidate.name, candidate);
  }
}

function resolveCustomProperties(
  candidates: ReadonlyMap<string, Candidate>,
  parent: ComputedStyle | null,
): Readonly<CustomProperties> {
  const result: CustomProperties = {};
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
  const resolvedProperties: CustomProperties = {};
  for (const name of Object.keys(result)) {
    const customProperty = name as CSSCustomProperty;
    const resolved = resolveCustomProperty(customProperty, result, new Set());
    if (resolved !== undefined) {
      resolvedProperties[customProperty] = resolved;
    }
  }
  return resolvedProperties;
}

function resolveCustomProperty(
  name: CSSCustomProperty,
  properties: Readonly<CustomProperties>,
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
  customProperties: Readonly<CustomProperties>,
  resolving: ReadonlySet<CSSCustomProperty> = new Set(),
): string | undefined {
  if (!value?.includes("var(")) {
    return value;
  }
  const invalidVariable = "\0";
  const result = value.replace(
    /var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\)/gu,
    (_match, name: string, fallback: string | undefined) => {
      const replacement =
        resolveCustomProperty(
          name as CSSCustomProperty,
          customProperties,
          resolving,
        ) ?? fallback;
      if (replacement === undefined) {
        return invalidVariable;
      }
      return replacement.trim();
    },
  );
  return result.includes(invalidVariable) ? undefined : result;
}

function compareCandidate(left: Candidate, right: Candidate): number {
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

function selectorSpecificity(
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

function resolveValue(
  property: CSSComputedProperty,
  specified: string | undefined,
  parent: ComputedStyle | null,
  resolved: Readonly<ResolvedStyleValues>,
): string {
  const definition = CSS_PROPERTY_DEFINITIONS[property];
  if (
    specified === "inherit" ||
    (specified === "unset" && definition.inherited)
  ) {
    return (
      parent?.[property] ??
      computedValue(property, definition.initial, parent, resolved)
    );
  }
  const cascaded =
    specified === undefined ||
    specified === "initial" ||
    specified === "revert" ||
    specified === "revert-layer" ||
    specified === "unset"
      ? definition.inherited
        ? (parent?.[property] ?? definition.initial)
        : definition.initial
      : specified;
  return computedValue(property, cascaded, parent, resolved);
}

function computedValue(
  property: CSSComputedProperty,
  value: string,
  parent: ComputedStyle | null,
  resolved: Readonly<ResolvedStyleValues>,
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
  if (property === "background-position") {
    return computedBackgroundPosition(specified);
  }
  if (property === "line-height" && /^\d+(?:\.\d+)?%$/u.test(specified)) {
    const fontSize = numericPixels(resolved["font-size"] ?? "16px") ?? 16;
    return `${String((Number.parseFloat(specified) / 100) * fontSize)}px`;
  }
  if (property === "line-height" && /^\d+(?:\.\d+)?$/u.test(specified)) {
    const fontSize = numericPixels(resolved["font-size"] ?? "16px") ?? 16;
    return `${String(Number(specified) * fontSize)}px`;
  }
  if (
    (property === "width" || property === "height") &&
    /^-?\d+(?:\.\d+)?%$/u.test(specified)
  ) {
    const basis = numericPixels(parent?.[property] ?? "");
    if (basis !== null) {
      return `${String((Number.parseFloat(specified) / 100) * basis)}px`;
    }
  }
  if (
    (property === "min-width" || property === "min-height") &&
    specified === "auto"
  ) {
    return "0px";
  }
  if (property.endsWith("-width")) {
    const keyword = { thin: "1px", medium: "3px", thick: "5px" }[specified];
    if (keyword !== undefined) {
      return keyword;
    }
  }
  if (property === "box-shadow") {
    return specified.replace(/\b[a-z][a-z0-9-]*\b/giu, (component) =>
      CSS_SYSTEM_COLOR_KEYWORDS.has(component.toLowerCase())
        ? "rgb(0, 0, 0)"
        : component,
    );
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

function computedBackgroundPosition(value: string): string {
  return value
    .split(",")
    .map((layer) => {
      const components = layer.trim().split(/\s+/u);
      const specified =
        components.length !== 1
          ? components.join(" ")
          : components[0] === "top" || components[0] === "bottom"
            ? `center ${components[0]}`
            : `${components[0] ?? "center"} center`;
      return specified
        .replace(/\b(?:left|top)\b/gu, "0%")
        .replace(/\bcenter\b/gu, "50%")
        .replace(/\b(?:right|bottom)\b/gu, "100%");
    })
    .join(", ");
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

function isColorValue(value: string): boolean {
  return /^(?:transparent|black|white|red|green|blue|#[0-9a-f]{3}|#[0-9a-f]{6})$/u.test(
    value,
  );
}
