import {
  CSS_NAMED_COLOR_KEYWORDS,
  CSS_SHORTHAND_PROPERTY_NAMES,
  CSS_SYSTEM_COLOR_KEYWORDS,
  definitionForProperty,
  functionGrammar,
  GENERIC_FONT_FAMILY_KEYWORDS,
  propertyGrammar,
  STANDARD_CSS_PROPERTIES,
  typeGrammar,
} from "./definitions.js";
import { isValidCSSMathLength } from "./math.js";
import {
  cssShorthandComponentLonghands,
  cssShorthandLonghands,
  expandCSSShorthand,
  serializeCSSShorthand,
} from "./shorthands.js";
import type { CSSToken } from "./syntax.js";
import { matchCSSGrammar, tokenizeCSS } from "./syntax.js";

const SUPPORTED_PROPERTIES = new Set<string>(STANDARD_CSS_PROPERTIES);
const SHORTHANDS_BY_LONGHAND = new Map<string, readonly string[]>();
for (const shorthand of CSS_SHORTHAND_PROPERTY_NAMES) {
  for (const longhand of cssShorthandLonghands(shorthand) ?? []) {
    SHORTHANDS_BY_LONGHAND.set(longhand, [
      ...(SHORTHANDS_BY_LONGHAND.get(longhand) ?? []),
      shorthand,
    ]);
  }
}
for (const [longhand, shorthands] of SHORTHANDS_BY_LONGHAND) {
  if (longhand.startsWith("border-")) {
    SHORTHANDS_BY_LONGHAND.set(
      longhand,
      [...shorthands].sort(
        (left, right) =>
          (cssShorthandLonghands(right)?.length ?? 0) -
          (cssShorthandLonghands(left)?.length ?? 0),
      ),
    );
  }
}
const CSS_WIDE_KEYWORDS = new Set([
  "initial",
  "inherit",
  "unset",
  "revert",
  "revert-layer",
]);
const grammarResolver = {
  type: typeGrammar,
  property: propertyGrammar,
  function: functionGrammar,
};

function asciiLowercase(value: string): string {
  return value.replace(/[A-Z]/gu, (character) => character.toLowerCase());
}

export function cssPropertyIDLName(name: string): string {
  if (name === "float") {
    return "cssFloat";
  }
  return name.replaceAll(/-([a-z])/gu, (_match, letter: string) =>
    letter.toUpperCase(),
  );
}

const CSS_COLOR_SERIALIZATIONS: Readonly<Record<string, string>> = {
  aqua: "rgb(0, 255, 255)",
  black: "rgb(0, 0, 0)",
  blue: "rgb(0, 0, 255)",
  gray: "rgb(128, 128, 128)",
  green: "rgb(0, 128, 0)",
  lime: "rgb(0, 255, 0)",
  navy: "rgb(0, 0, 128)",
  pink: "rgb(255, 192, 203)",
  purple: "rgb(128, 0, 128)",
  red: "rgb(255, 0, 0)",
  silver: "rgb(192, 192, 192)",
  white: "rgb(255, 255, 255)",
  yellow: "rgb(255, 255, 0)",
  canvastext: "rgb(0, 0, 0)",
  transparent: "rgba(0, 0, 0, 0)",
};

export function serializeCSSColor(value: string, currentColor: string): string {
  const normalized = asciiLowercase(value);
  if (normalized === "currentcolor") {
    return currentColor;
  }
  const hexadecimal = /^#([\da-f]{3}|[\da-f]{6})$/u.exec(normalized)?.[1];
  if (hexadecimal !== undefined) {
    const expanded =
      hexadecimal.length === 3
        ? hexadecimal.replace(/./gu, (digit) => `${digit}${digit}`)
        : hexadecimal;
    return `rgb(${String(Number.parseInt(expanded.slice(0, 2), 16))}, ${String(Number.parseInt(expanded.slice(2, 4), 16))}, ${String(Number.parseInt(expanded.slice(4, 6), 16))})`;
  }
  return CSS_COLOR_SERIALIZATIONS[normalized] ?? value;
}

export function isSupportedCSSProperty(property: string): boolean {
  return property.startsWith("--") || SUPPORTED_PROPERTIES.has(property);
}

export function parseCSSDeclarationValue(
  name: string,
  sourceTokens: readonly CSSToken[],
): { readonly value: string; readonly important: boolean } | null {
  let tokens = trimWhitespace(sourceTokens);
  if (!validComponentValues(tokens)) {
    return null;
  }
  let important = false;
  let last = tokens.length - 1;
  const lastToken = tokens[last];
  if (
    lastToken?.type === "ident" &&
    asciiLowercase(lastToken.value) === "important"
  ) {
    last -= 1;
    while (tokens[last]?.type === "whitespace") {
      last -= 1;
    }
    const marker = tokens[last];
    if (marker?.type === "delim" && marker.value === "!") {
      important = true;
      tokens = trimWhitespace(tokens.slice(0, last));
    }
  }
  const value =
    name.startsWith("--") && tokens.length === 0 && sourceTokens.length > 0
      ? " "
      : name.startsWith("--")
        ? tokens.map((token) => token.raw).join("")
        : serializeStandardPropertyTokens(name, tokens);
  return isValidCSSPropertyValue(name, tokens, value)
    ? { value, important }
    : null;
}

export interface CSSDeclaration {
  readonly name: string;
  readonly value: string;
  readonly important: boolean;
  readonly pendingShorthand?: { readonly name: string; readonly value: string };
}

export function parseCSSDeclarations(source: string): CSSDeclaration[] {
  const declarations: CSSDeclaration[] = [];
  for (const component of splitComponents(tokenizeCSS(source), "semicolon")) {
    const tokens = declarationComponent(component);
    const separator = topLevelTokenIndex(tokens, "colon");
    if (separator < 0) {
      continue;
    }
    const nameTokens = trimWhitespace(tokens.slice(0, separator));
    if (nameTokens.length !== 1 || nameTokens[0]?.type !== "ident") {
      continue;
    }
    const name = normalizedPropertyName(nameTokens[0].value);
    if (!isSupportedCSSProperty(name)) {
      continue;
    }
    const parsed = parseCSSDeclarationValue(name, tokens.slice(separator + 1));
    if (parsed === null) {
      continue;
    }
    const affected = cssShorthandLonghands(name) ?? [name];
    if (
      affected.some(
        (property) =>
          declarations.find((declaration) => declaration.name === property)
            ?.important === true && !parsed.important,
      )
    ) {
      continue;
    }
    for (const property of affected) {
      const index = declarations.findIndex(
        (declaration) => declaration.name === property,
      );
      if (index >= 0) {
        declarations.splice(index, 1);
      }
    }
    replaceCSSDeclaration(declarations, name, parsed.value, parsed.important);
  }
  return declarations;
}

export function serializeCSSDeclarations(
  declarations: readonly CSSDeclaration[],
): string {
  const serialized: string[] = [];
  const emitted = new Set<string>();
  for (const declaration of declarations) {
    if (emitted.has(declaration.name)) {
      continue;
    }
    const shorthand = (SHORTHANDS_BY_LONGHAND.get(declaration.name) ?? []).find(
      (candidate) =>
        canSerializeShorthandAt(declarations, candidate, emitted) &&
        cssDeclarationValue(declarations, candidate) !== null,
    );
    const shorthandDeclaration =
      shorthand === undefined
        ? null
        : cssDeclarationValue(declarations, shorthand);
    if (shorthand !== undefined && shorthandDeclaration !== null) {
      for (const longhand of cssShorthandLonghands(shorthand) ?? []) {
        emitted.add(longhand);
      }
      serialized.push(
        `${shorthand}: ${shorthandDeclaration.value}${shorthandDeclaration.important ? " !important" : ""};`,
      );
      continue;
    }
    if (declaration.pendingShorthand !== undefined) {
      continue;
    }
    serialized.push(
      `${declaration.name}: ${declaration.value}${declaration.important ? " !important" : ""};`,
    );
  }
  return serialized.join(" ");
}

export function cssDeclarationValue(
  declarations: readonly CSSDeclaration[],
  name: string,
): CSSDeclaration | null {
  const declaration = declarations.find((item) => item.name === name);
  if (declaration !== undefined) {
    return declaration;
  }
  const longhands = cssShorthandComponentLonghands(name);
  if (longhands === null) {
    return null;
  }
  const byName = new Map(declarations.map((item) => [item.name, item]));
  const components = longhands.map((longhand) => byName.get(longhand));
  const first = components[0];
  if (
    first === undefined ||
    components.some((component) => component?.important !== first.important)
  ) {
    return null;
  }
  const pending = first.pendingShorthand;
  if (
    components.some((component) => component?.pendingShorthand !== undefined)
  ) {
    return pending?.name === name &&
      components.every((component) => component?.pendingShorthand === pending)
      ? { name, value: pending.value, important: first.important }
      : null;
  }
  const value = serializeCSSShorthand(
    name,
    new Map(
      longhands.map((longhand, index) => [
        longhand,
        components[index]?.value ?? "",
      ]),
    ),
  );
  return value === null ? null : { name, value, important: first.important };
}

export function setCSSDeclaration(
  declarations: readonly CSSDeclaration[],
  name: string,
  value: string,
  important: boolean,
): CSSDeclaration[] {
  const result = [...declarations];
  replaceCSSDeclaration(result, name, value, important);
  return result;
}

export function removeCSSDeclaration(
  declarations: readonly CSSDeclaration[],
  name: string,
): { readonly declarations: CSSDeclaration[]; readonly value: string } {
  const longhands = cssShorthandLonghands(name);
  const declaration = cssDeclarationValue(declarations, name);
  if (
    declaration === null &&
    (longhands === null ||
      !declarations.some((item) => longhands.includes(item.name)))
  ) {
    return { declarations: [...declarations], value: "" };
  }
  return {
    declarations: declarations.filter((item) =>
      longhands?.includes(item.name) === true ? false : item.name !== name,
    ),
    value: declaration?.value ?? "",
  };
}

function replaceCSSDeclaration(
  declarations: CSSDeclaration[],
  name: string,
  value: string,
  important: boolean,
): void {
  const longhands = cssShorthandLonghands(name);
  const pendingShorthand =
    longhands !== null && hasDeferredValue(tokenizeCSS(value))
      ? { name, value }
      : undefined;
  const values =
    longhands === null || pendingShorthand !== undefined
      ? null
      : expandCSSShorthand(name, value);
  const replacements =
    longhands !== null && pendingShorthand !== undefined
      ? longhands.map((name) => ({
          name,
          value: "",
          important,
          pendingShorthand,
        }))
      : longhands === null || values === null
        ? [{ name, value, important }]
        : longhands.map((longhand) => ({
            name: longhand,
            value: values.get(longhand) ?? "",
            important,
          }));
  for (const replacement of replacements) {
    const index = declarations.findIndex(
      (declaration) => declaration.name === replacement.name,
    );
    if (index >= 0) {
      declarations.splice(index, 1);
    }
    declarations.push(replacement);
  }
}

function canSerializeShorthandAt(
  declarations: readonly CSSDeclaration[],
  shorthand: string,
  emitted: ReadonlySet<string>,
): boolean {
  if (shorthand === "all") {
    return true;
  }
  const longhands = cssShorthandLonghands(shorthand);
  if (longhands === null || longhands.some((name) => emitted.has(name))) {
    return false;
  }
  const indexes = longhands.map((longhand) =>
    declarations.findIndex((declaration) => declaration.name === longhand),
  );
  if (indexes.some((index) => index < 0)) {
    return false;
  }
  const start = Math.min(...indexes);
  const end = Math.max(...indexes);
  if (
    /^border(?:-(?:width|style|color|top|right|bottom|left))?$/u.test(shorthand)
  ) {
    // Physical border declarations can be grouped across unrelated
    // declarations, but moving past a logical border can change the cascade.
    return !declarations
      .slice(start + 1, end)
      .some(({ name }) => /^border-(?:block|inline)-/u.test(name));
  }
  return end - start + 1 === indexes.length;
}

function declarationComponent(
  tokens: readonly CSSToken[],
): readonly CSSToken[] {
  let remainder = trimLeadingWhitespace(tokens);
  while (remainder[0]?.type === "at-keyword") {
    const blockEnd = firstTopLevelBlockEnd(remainder);
    if (blockEnd < 0) {
      return [];
    }
    remainder = trimLeadingWhitespace(remainder.slice(blockEnd + 1));
  }
  const colon = topLevelTokenIndex(remainder, "colon");
  const blockEnd = firstTopLevelBlockEnd(remainder);
  return blockEnd >= 0 && (colon < 0 || blockEnd < colon) ? [] : remainder;
}

function trimLeadingWhitespace(tokens: readonly CSSToken[]): CSSToken[] {
  let start = 0;
  while (tokens[start]?.type === "whitespace") {
    start += 1;
  }
  return tokens.slice(start);
}

function firstTopLevelBlockEnd(tokens: readonly CSSToken[]): number {
  let depth = 0;
  let entered = false;
  for (const [index, token] of tokens.entries()) {
    if (token.type === "open-curly") {
      depth += 1;
      entered = true;
    } else if (token.type === "close-curly" && entered && --depth === 0) {
      return index;
    }
  }
  return -1;
}

function splitComponents(
  tokens: readonly CSSToken[],
  separator: CSSToken["type"],
): CSSToken[][] {
  const result: CSSToken[][] = [];
  let current: CSSToken[] = [];
  const stack: string[] = [];
  for (const token of tokens) {
    if (token.type === separator && stack.length === 0) {
      result.push(current);
      current = [];
      continue;
    }
    updateNesting(stack, token);
    current.push(token);
  }
  result.push(current);
  return result;
}

function topLevelTokenIndex(
  tokens: readonly CSSToken[],
  type: CSSToken["type"],
): number {
  const stack: string[] = [];
  for (const [index, token] of tokens.entries()) {
    if (token.type === type && stack.length === 0) {
      return index;
    }
    updateNesting(stack, token);
  }
  return -1;
}

function updateNesting(stack: string[], token: CSSToken): void {
  if (token.type === "function" || token.type === "open-paren") {
    stack.push("close-paren");
  } else if (token.type === "open-square") {
    stack.push("close-square");
  } else if (token.type === "open-curly") {
    stack.push("close-curly");
  } else if (token.type === stack.at(-1)) {
    stack.pop();
  }
}

function normalizedPropertyName(name: string): string {
  return name.startsWith("--") ? name : asciiLowercase(name);
}

function serializeStandardPropertyTokens(
  name: string,
  tokens: readonly CSSToken[],
): string {
  if (
    name === "font-family" &&
    tokens.length === 1 &&
    tokens[0]?.type === "string"
  ) {
    return serializeFontFamilyName(tokens[0].value);
  }
  if (
    tokens[0]?.type === "function" &&
    asciiLowercase(tokens[0].value) === "url" &&
    tokens.at(-1)?.type === "close-paren"
  ) {
    const contents = tokens.slice(1, -1);
    const url =
      contents.length === 1 && contents[0]?.type === "string"
        ? contents[0].value
        : contents
            .map((token) => token.raw)
            .join("")
            .trim();
    return `url(${JSON.stringify(url)})`;
  }
  const serialized = tokens
    .map((token, index) => {
      if (token.type === "comma" && canonicalizeFunctionCommas(name)) {
        return ", ";
      }
      if (
        token.type === "whitespace" &&
        tokens[index - 1]?.type === "comma" &&
        canonicalizeFunctionCommas(name)
      ) {
        return "";
      }
      if (token.type === "number") {
        return String(token.value);
      }
      if (token.type === "dimension") {
        return `${String(token.value)}${token.unit}`;
      }
      if (token.type === "percentage") {
        return `${String(token.value)}%`;
      }
      if (token.type === "string") {
        return JSON.stringify(token.value);
      }
      return token.raw;
    })
    .join("");
  if (name === "flex-basis" && serialized === "0") {
    return "0px";
  }
  if (
    isColorProperty(name) &&
    tokens.length === 1 &&
    tokens[0]?.type === "ident"
  ) {
    return asciiLowercase(tokens[0].value);
  }
  if (
    isColorProperty(name) &&
    tokens.length === 1 &&
    tokens[0]?.type === "hash"
  ) {
    return canonicalHexColor(tokens[0].value) ?? serialized;
  }
  if (isColorProperty(name) && tokens[0]?.type === "function") {
    return canonicalColorFunction(serialized);
  }
  if (name === "background-position") {
    return canonicalBackgroundPosition(serialized) ?? serialized;
  }
  if (name === "background-repeat") {
    return canonicalBackgroundRepeat(tokens) ?? serialized;
  }
  return name === "content"
    ? serialized.replace(
        /counter\(([^,()]+),\s*decimal\)/gu,
        (_match, counterName: string) => `counter(${counterName.trim()})`,
      )
    : serialized;
}

function canonicalBackgroundRepeat(tokens: readonly CSSToken[]): string | null {
  const layers = splitComponents(tokens, "comma");
  const serializedLayers: string[] = [];
  for (const layer of layers) {
    const keywords: string[] = [];
    for (const token of layer) {
      if (token.type === "whitespace") {
        continue;
      }
      if (token.type !== "ident") {
        return null;
      }
      keywords.push(asciiLowercase(token.value));
    }
    if (keywords.length === 0 || keywords.length > 2) {
      return null;
    }
    const first = keywords[0] ?? "";
    const second = keywords[1];
    if (second === undefined) {
      serializedLayers.push(first);
      continue;
    }
    if (first === second) {
      serializedLayers.push(first);
    } else if (first === "repeat" && second === "no-repeat") {
      serializedLayers.push("repeat-x");
    } else if (first === "no-repeat" && second === "repeat") {
      serializedLayers.push("repeat-y");
    } else {
      serializedLayers.push(`${first} ${second}`);
    }
  }
  return serializedLayers.join(", ");
}

function serializeFontFamilyName(value: string): string {
  const words = value.split(" ");
  const normalized = asciiLowercase(value);
  const canSerializeUnquoted =
    !value.includes("  ") &&
    words.every((word) =>
      /^-?(?:[_a-z]|[^\x00-\x7f])(?:[-_a-z0-9]|[^\x00-\x7f])*$/iu.test(word),
    ) &&
    !GENERIC_FONT_FAMILY_KEYWORDS.has(normalized) &&
    !CSS_WIDE_KEYWORDS.has(normalized) &&
    normalized !== "default" &&
    normalized !== "revert-rule";
  return canSerializeUnquoted ? value : JSON.stringify(value);
}

function canonicalizeFunctionCommas(name: string): boolean {
  return (
    isColorProperty(name) ||
    name === "background-image" ||
    name === "padding" ||
    name === "width"
  );
}

function canonicalColorFunction(value: string): string {
  const rgb = /^(rgba?)\(([^)]+)\)$/iu.exec(value);
  if (rgb !== null && rgb[2]?.includes(",") === true) {
    const components = rgb[2].split(",").map((component) => component.trim());
    const channels = components.slice(0, 3).map(canonicalRGBChannel);
    const alpha = components[3];
    return `${asciiLowercase(rgb[1] ?? "rgb")}(${[
      ...channels,
      ...(alpha === undefined ? [] : [canonicalAlpha(alpha)]),
    ].join(", ")})`;
  }
  const modernRGB =
    /^rgba?\(\s*([^\s/]+)\s+([^\s/]+)\s+([^\s/]+)(?:\s*\/\s*([^\s)]+))?\s*\)$/iu.exec(
      value,
    );
  if (modernRGB !== null) {
    const channels = modernRGB.slice(1, 4).map(canonicalRGBChannel);
    const alpha = modernRGB[4];
    return `${alpha === undefined || Number(alpha) === 1 ? "rgb" : "rgba"}(${[
      ...channels,
      ...(alpha === undefined || Number(alpha) === 1
        ? []
        : [canonicalAlpha(alpha)]),
    ].join(", ")})`;
  }
  const hsl =
    /^hsla?\(\s*([+-]?(?:\d*\.)?\d+)(?:deg)?\s*,\s*([+-]?(?:\d*\.)?\d+)%\s*,\s*([+-]?(?:\d*\.)?\d+)%(?:\s*,\s*([^\s)]+))?\s*\)$/iu.exec(
      value,
    );
  if (hsl !== null) {
    const [red, green, blue] = hslToRGB(
      Number(hsl[1]),
      Number(hsl[2]) / 100,
      Number(hsl[3]) / 100,
    );
    const alpha = hsl[4];
    return `${alpha === undefined || Number(alpha) === 1 ? "rgb" : "rgba"}(${[
      red,
      green,
      blue,
      ...(alpha === undefined || Number(alpha) === 1
        ? []
        : [canonicalAlpha(alpha)]),
    ].join(", ")})`;
  }
  const oklch = /^oklch\(\s*([+-]?(?:\d*\.)?\d+)%/iu.exec(value);
  return oklch === null
    ? value.replaceAll(/,\s*/gu, ", ")
    : value.replace(oklch[0], `oklch(${String(Number(oklch[1]) / 100)}`);
}

function canonicalHexColor(value: string): string | null {
  if (!/^(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/iu.test(value)) {
    return null;
  }
  const expanded =
    value.length <= 4
      ? value.replace(/./gu, (digit) => `${digit}${digit}`)
      : value;
  const channels = [0, 2, 4].map((offset) =>
    Number.parseInt(expanded.slice(offset, offset + 2), 16),
  );
  if (expanded.length === 6 || expanded.slice(6) === "ff") {
    return `rgb(${channels.join(", ")})`;
  }
  const alpha = Number.parseInt(expanded.slice(6), 16) / 255;
  return `rgba(${channels.join(", ")}, ${String(Number(alpha.toFixed(3)))})`;
}

function canonicalRGBChannel(value: string): string {
  const percentage = /^([+-]?(?:\d*\.)?\d+)%$/u.exec(value)?.[1];
  return percentage === undefined
    ? value
    : String(Math.round((Number(percentage) * 255) / 100));
}

function canonicalAlpha(value: string): string {
  const percentage = /^([+-]?(?:\d*\.)?\d+)%$/u.exec(value)?.[1];
  return percentage === undefined ? value : String(Number(percentage) / 100);
}

function hslToRGB(
  hue: number,
  saturation: number,
  lightness: number,
): readonly [number, number, number] {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const sector = (((hue % 360) + 360) % 360) / 60;
  const intermediate = chroma * (1 - Math.abs((sector % 2) - 1));
  const [red, green, blue] =
    sector < 1
      ? [chroma, intermediate, 0]
      : sector < 2
        ? [intermediate, chroma, 0]
        : sector < 3
          ? [0, chroma, intermediate]
          : sector < 4
            ? [0, intermediate, chroma]
            : sector < 5
              ? [intermediate, 0, chroma]
              : [chroma, 0, intermediate];
  const match = lightness - chroma / 2;
  return [red, green, blue].map((channel) =>
    Math.round((channel + match) * 255),
  ) as unknown as readonly [number, number, number];
}

function canonicalBackgroundPosition(value: string): string | null {
  const layers = value.split(",").map((layer) => layer.trim().split(/\s+/u));
  const canonical: string[] = [];
  for (const components of layers) {
    if (components.length === 1) {
      const component = asciiLowercase(components[0] ?? "");
      if (component === "top" || component === "bottom") {
        canonical.push(`center ${component}`);
      } else if (isHorizontalPosition(component)) {
        canonical.push(`${component} center`);
      } else {
        return null;
      }
      continue;
    }
    if (components.length !== 2) {
      const positioned = canonicalOffsetPosition(components);
      if (positioned === null) {
        return null;
      }
      canonical.push(positioned);
      continue;
    }
    const first = asciiLowercase(components[0] ?? "");
    const second = asciiLowercase(components[1] ?? "");
    if (
      (first === "top" || first === "bottom") &&
      isHorizontalKeyword(second)
    ) {
      canonical.push(`${second} ${first}`);
    } else if (isHorizontalPosition(first) && isVerticalPosition(second)) {
      canonical.push(`${first} ${second}`);
    } else {
      return null;
    }
  }
  return canonical.join(", ");
}

function canonicalOffsetPosition(components: readonly string[]): string | null {
  if (components.length !== 3 && components.length !== 4) {
    return null;
  }
  let horizontal: string | null = null;
  let vertical: string | null = null;
  for (let index = 0; index < components.length; index += 1) {
    const keyword = asciiLowercase(components[index] ?? "");
    const next = components[index + 1];
    const offset = next !== undefined && isPositionLength(next) ? next : null;
    if (keyword === "left" || keyword === "right") {
      if (horizontal !== null) {
        return null;
      }
      horizontal = offset === null ? keyword : `${keyword} ${offset}`;
    } else if (keyword === "top" || keyword === "bottom") {
      if (vertical !== null) {
        return null;
      }
      vertical = offset === null ? keyword : `${keyword} ${offset}`;
    } else {
      return null;
    }
    if (offset !== null) {
      index += 1;
    }
  }
  return horizontal === null || vertical === null
    ? null
    : `${horizontal} ${vertical}`;
}

function isHorizontalKeyword(value: string): boolean {
  return value === "left" || value === "right" || value === "center";
}

function isHorizontalPosition(value: string): boolean {
  return isHorizontalKeyword(value) || isPositionLength(value);
}

function isVerticalPosition(value: string): boolean {
  return (
    value === "top" ||
    value === "bottom" ||
    value === "center" ||
    isPositionLength(value)
  );
}

function isPositionLength(value: string): boolean {
  return /^[+-]?(?:\d*\.)?\d+(?:[a-z]+|%)$/iu.test(value);
}

export function supportsCSSDeclaration(
  property: string,
  value: string,
): boolean {
  if (property !== property.trim()) {
    return false;
  }
  const name = property.startsWith("--") ? property : asciiLowercase(property);
  if (!isSupportedCSSProperty(name)) {
    return false;
  }
  const parsed = parseCSSDeclarationValue(name, tokenizeCSS(value));
  return parsed !== null && !parsed.important;
}

function validComponentValues(tokens: readonly CSSToken[]): boolean {
  const stack: string[] = [];
  for (const token of tokens) {
    if (token.type === "bad-string") {
      return false;
    }
    if (
      token.type === "close-paren" ||
      token.type === "close-square" ||
      token.type === "close-curly"
    ) {
      if (stack.at(-1) !== token.type) {
        return false;
      }
      stack.pop();
    } else if (token.type === "function" || token.type === "open-paren") {
      stack.push("close-paren");
    } else if (token.type === "open-square") {
      stack.push("close-square");
    } else if (token.type === "open-curly") {
      stack.push("close-curly");
    }
  }
  return stack.length === 0;
}

function trimWhitespace(tokens: readonly CSSToken[]): CSSToken[] {
  let start = 0;
  let end = tokens.length;
  while (tokens[start]?.type === "whitespace") {
    start += 1;
  }
  while (tokens[end - 1]?.type === "whitespace") {
    end -= 1;
  }
  return tokens.slice(start, end);
}

export function isValidCSSPropertyValue(
  name: string,
  tokens: readonly CSSToken[],
  value: string,
): boolean {
  if (name.startsWith("--")) {
    return true;
  }
  if (value === "") {
    return false;
  }
  const significant = tokens.filter((token) => token.type !== "whitespace");
  if (hasDeferredValue(significant)) {
    return true;
  }
  if (
    significant.length === 1 &&
    significant[0]?.type === "ident" &&
    CSS_WIDE_KEYWORDS.has(asciiLowercase(significant[0].value))
  ) {
    return true;
  }
  if (cssShorthandLonghands(name) !== null) {
    return expandCSSShorthand(name, value) !== null;
  }
  if (name === "outline-color" && value.toLowerCase() === "invert") {
    return true;
  }
  if (
    significant[0]?.type === "function" &&
    ["calc", "min", "max", "clamp"].includes(
      asciiLowercase(significant[0].value),
    )
  ) {
    return isValidCSSMathLength(significant);
  }
  if (isColorProperty(name)) {
    return validColor(significant);
  }
  const definition = definitionForProperty(name);
  if (
    definition !== null &&
    matchCSSGrammar(definition.grammar, significant, grammarResolver) !== null
  ) {
    return true;
  }
  return significant.some((token) => token.type === "function");
}

function hasDeferredValue(tokens: readonly CSSToken[]): boolean {
  return tokens.some(
    (token) =>
      token.type === "function" &&
      ["var", "env"].includes(asciiLowercase(token.value)),
  );
}

function validColor(tokens: readonly CSSToken[]): boolean {
  const token = tokens[0];
  if (
    token?.type === "function" &&
    [
      "rgb",
      "rgba",
      "hsl",
      "hsla",
      "hwb",
      "lab",
      "lch",
      "oklab",
      "oklch",
      "color",
    ].includes(asciiLowercase(token.value))
  ) {
    if (tokens.at(-1)?.type !== "close-paren") {
      return false;
    }
    if (["rgb", "rgba"].includes(asciiLowercase(token.value))) {
      const source = tokens.map((item) => item.raw).join("");
      const legacy = /^rgba?\(([^)]+)\)$/iu.exec(source)?.[1];
      if (legacy?.includes(",") === true) {
        const channels = legacy
          .split(",")
          .slice(0, 3)
          .map((item) => item.trim());
        const percentages = channels.filter((item) => item.endsWith("%"));
        if (
          percentages.length !== 0 &&
          percentages.length !== channels.length
        ) {
          return false;
        }
      }
    }
    return true;
  }
  if (tokens.length !== 1) {
    return false;
  }
  if (token?.type === "ident") {
    const keyword = asciiLowercase(token.value);
    return (
      keyword === "currentcolor" ||
      keyword === "transparent" ||
      CSS_NAMED_COLOR_KEYWORDS.has(keyword) ||
      CSS_SYSTEM_COLOR_KEYWORDS.has(keyword)
    );
  }
  return (
    token?.type === "hash" &&
    /^(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/iu.test(token.value)
  );
}

function isColorProperty(name: string): boolean {
  return (
    name === "color" ||
    name === "background-color" ||
    name === "caret-color" ||
    name === "outline-color" ||
    name.endsWith("-color")
  );
}
