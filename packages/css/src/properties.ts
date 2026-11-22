function asciiLowercase(value: string): string {
  return value.replace(/[A-Z]/gu, (character) => character.toLowerCase());
}
import {
  CSS_LONGHAND_PROPERTIES,
  CSS_NAMED_COLOR_KEYWORDS,
  CSS_SYSTEM_COLOR_KEYWORDS,
  GENERIC_FONT_FAMILY_KEYWORDS,
  STANDARD_CSS_PROPERTIES,
} from "./constants.js";
import { isValidCSSMathLength } from "./math.js";
import type { CSSToken } from "./syntax.js";
import { tokenizeCSS } from "./syntax.js";

const SUPPORTED_PROPERTIES = new Set<string>(STANDARD_CSS_PROPERTIES);

interface ShorthandDefinition {
  readonly longhands: readonly string[];
  readonly expand: (value: string) => readonly string[] | null;
  readonly serialize: (values: readonly string[]) => string | null;
}

const SHORTHAND_DEFINITIONS = new Map<string, ShorthandDefinition>();
const CSS_WIDE_KEYWORDS = new Set([
  "initial",
  "inherit",
  "unset",
  "revert",
  "revert-layer",
]);

const ALL_LONGHANDS = CSS_LONGHAND_PROPERTIES.filter(
  (name) => name !== "direction" && name !== "unicode-bidi",
);

SHORTHAND_DEFINITIONS.set("all", {
  longhands: ALL_LONGHANDS,
  expand: (value) =>
    CSS_WIDE_KEYWORDS.has(asciiLowercase(value))
      ? ALL_LONGHANDS.map(() => value)
      : null,
  serialize: (values) => {
    const first = values[0];
    return first !== undefined && values.every((value) => value === first)
      ? first
      : null;
  },
});

function defineFourSideShorthand(
  name: string,
  longhands: readonly [string, string, string, string],
): void {
  SHORTHAND_DEFINITIONS.set(name, {
    longhands,
    expand: expandFourSideShorthand,
    serialize: serializeFourSideShorthand,
  });
}

function definePairShorthand(
  name: string,
  longhands: readonly [string, string],
): void {
  SHORTHAND_DEFINITIONS.set(name, {
    longhands,
    expand: expandPairShorthand,
    serialize: serializePairShorthand,
  });
}

defineFourSideShorthand("margin", [
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
]);
defineFourSideShorthand("padding", [
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
]);
defineFourSideShorthand("inset", ["top", "right", "bottom", "left"]);
defineFourSideShorthand("border-color", [
  "border-top-color",
  "border-right-color",
  "border-bottom-color",
  "border-left-color",
]);
defineFourSideShorthand("border-style", [
  "border-top-style",
  "border-right-style",
  "border-bottom-style",
  "border-left-style",
]);
defineFourSideShorthand("border-width", [
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
]);

definePairShorthand("margin-block", ["margin-block-start", "margin-block-end"]);
definePairShorthand("margin-inline", [
  "margin-inline-start",
  "margin-inline-end",
]);
definePairShorthand("padding-block", [
  "padding-block-start",
  "padding-block-end",
]);
definePairShorthand("padding-inline", [
  "padding-inline-start",
  "padding-inline-end",
]);
definePairShorthand("inset-block", ["inset-block-start", "inset-block-end"]);
definePairShorthand("inset-inline", ["inset-inline-start", "inset-inline-end"]);
definePairShorthand("border-block-color", [
  "border-block-start-color",
  "border-block-end-color",
]);
definePairShorthand("border-block-style", [
  "border-block-start-style",
  "border-block-end-style",
]);
definePairShorthand("border-block-width", [
  "border-block-start-width",
  "border-block-end-width",
]);
definePairShorthand("border-inline-color", [
  "border-inline-start-color",
  "border-inline-end-color",
]);
definePairShorthand("border-inline-style", [
  "border-inline-start-style",
  "border-inline-end-style",
]);
definePairShorthand("border-inline-width", [
  "border-inline-start-width",
  "border-inline-end-width",
]);
definePairShorthand("overflow", ["overflow-x", "overflow-y"]);

SHORTHAND_DEFINITIONS.set("background", {
  longhands: [
    "background-color",
    "background-image",
    "background-position",
    "background-size",
    "background-repeat",
    "background-attachment",
  ],
  expand: (value) => {
    const tokens = trimWhitespace(tokenizeCSS(value));
    return validColor(tokens)
      ? [value, "none", "0% 0%", "auto auto", "repeat", "scroll"]
      : null;
  },
  serialize: (values) => {
    if (values.length !== 6) {
      return null;
    }
    const [color, image, position, size, repeat, attachment] = values;
    return image === "none" &&
      position === "0% 0%" &&
      size === "auto auto" &&
      repeat === "repeat" &&
      attachment === "scroll"
      ? (color ?? null)
      : null;
  },
});

SHORTHAND_DEFINITIONS.set("font", {
  longhands: [
    "font-style",
    "font-variant",
    "font-weight",
    "font-size",
    "line-height",
    "font-family",
  ],
  expand: (value) =>
    CSS_WIDE_KEYWORDS.has(asciiLowercase(value))
      ? Array<string>(6).fill(value)
      : expandFontShorthand(value),
  serialize: serializeFontShorthand,
});

SHORTHAND_DEFINITIONS.set("flex", {
  longhands: ["flex-grow", "flex-shrink", "flex-basis"],
  expand: (value) => {
    const components = value.trim().split(/\s+/u);
    if (components.length === 1 && components[0] === "0") {
      return ["0", "1", "0px"];
    }
    return components.length === 3 ? components : null;
  },
  serialize: (values) => (values.length === 3 ? values.join(" ") : null),
});

function expandFontShorthand(value: string): readonly string[] | null {
  const match =
    /^(.*?)\s*((?:\d*\.)?\d+(?:[a-z]+|%)|(?:xx?-small|small|medium|large|x-large|xx-large|smaller|larger))(?:\s*\/\s*([^\s]+))?\s+(.+)$/iu.exec(
      value,
    );
  if (match === null) {
    return null;
  }
  let style = "normal";
  let variant = "normal";
  let weight = "normal";
  for (const component of (match[1] ?? "").trim().split(/\s+/u)) {
    const keyword = asciiLowercase(component);
    if (keyword === "" || keyword === "normal") {
      continue;
    }
    if (keyword === "italic" || keyword === "oblique") {
      if (style !== "normal") {
        return null;
      }
      style = component;
    } else if (keyword === "small-caps") {
      if (variant !== "normal") {
        return null;
      }
      variant = component;
    } else if (
      keyword === "bold" ||
      keyword === "bolder" ||
      keyword === "lighter" ||
      /^[1-9]00$/u.test(keyword)
    ) {
      if (weight !== "normal") {
        return null;
      }
      weight = component;
    } else {
      return null;
    }
  }
  return [
    style,
    variant,
    weight,
    match[2] ?? "",
    match[3] ?? "normal",
    match[4] ?? "",
  ];
}

function serializeFontShorthand(values: readonly string[]): string | null {
  if (values.length !== 6) {
    return null;
  }
  const [
    style = "",
    variant = "",
    weight = "",
    size = "",
    lineHeight = "",
    family = "",
  ] = values;
  return [
    style === "normal" ? "" : style,
    variant === "normal" ? "" : variant,
    weight === "normal" ? "" : weight,
    `${size}${lineHeight === "normal" ? "" : ` / ${lineHeight}`}`,
    family,
  ]
    .filter((component) => component !== "")
    .join(" ");
}

const BORDER_STYLES = new Set([
  "none",
  "hidden",
  "dotted",
  "dashed",
  "solid",
  "double",
  "groove",
  "ridge",
  "inset",
  "outset",
]);
const BORDER_WIDTHS = new Set(["thin", "medium", "thick"]);

function defineBorderSideShorthand(name: string, prefix: string): void {
  SHORTHAND_DEFINITIONS.set(name, {
    longhands: [`${prefix}-width`, `${prefix}-style`, `${prefix}-color`],
    expand: expandBorderComponents,
    serialize: serializeBorderComponents,
  });
}

defineBorderSideShorthand("border-top", "border-top");
defineBorderSideShorthand("border-right", "border-right");
defineBorderSideShorthand("border-bottom", "border-bottom");
defineBorderSideShorthand("border-left", "border-left");
defineBorderSideShorthand("border-block-start", "border-block-start");
defineBorderSideShorthand("border-block-end", "border-block-end");
defineBorderSideShorthand("border-inline-start", "border-inline-start");
defineBorderSideShorthand("border-inline-end", "border-inline-end");
defineBorderSideShorthand("outline", "outline");

SHORTHAND_DEFINITIONS.set("border", {
  longhands: [
    "border-top-width",
    "border-right-width",
    "border-bottom-width",
    "border-left-width",
    "border-top-style",
    "border-right-style",
    "border-bottom-style",
    "border-left-style",
    "border-top-color",
    "border-right-color",
    "border-bottom-color",
    "border-left-color",
  ],
  expand: (value) => {
    const components = expandBorderComponents(value);
    return components === null
      ? null
      : [
          ...Array<string>(4).fill(components[0] ?? ""),
          ...Array<string>(4).fill(components[1] ?? ""),
          ...Array<string>(4).fill(components[2] ?? ""),
        ];
  },
  serialize: (values) => {
    if (values.length !== 12) {
      return null;
    }
    const width = serializeFourSideShorthand(values.slice(0, 4));
    const style = serializeFourSideShorthand(values.slice(4, 8));
    const color = serializeFourSideShorthand(values.slice(8, 12));
    return width !== null &&
      style !== null &&
      color !== null &&
      !width.includes(" ") &&
      !style.includes(" ") &&
      !color.includes(" ")
      ? serializeBorderComponents([width, style, color])
      : null;
  },
});

export const CSS_FOUR_SIDE_SHORTHANDS = [
  "margin",
  "padding",
  "inset",
  "border-color",
  "border-style",
  "border-width",
];

export function cssShorthandLonghands(name: string): readonly string[] | null {
  return SHORTHAND_DEFINITIONS.get(name)?.longhands ?? null;
}

export function expandCSSShorthand(
  name: string,
  value: string,
): readonly string[] | null {
  const definition = SHORTHAND_DEFINITIONS.get(name);
  if (definition === undefined) {
    return null;
  }
  return CSS_WIDE_KEYWORDS.has(asciiLowercase(value))
    ? definition.longhands.map(() => value)
    : definition.expand(value);
}

export function serializeCSSShorthand(
  name: string,
  values: readonly string[],
): string | null {
  const cssWideValues = values.filter((value) =>
    CSS_WIDE_KEYWORDS.has(asciiLowercase(value)),
  );
  if (cssWideValues.length > 0) {
    const first = values[0];
    return first !== undefined && values.every((value) => value === first)
      ? first
      : null;
  }
  return SHORTHAND_DEFINITIONS.get(name)?.serialize(values) ?? null;
}

export function expandFourSideShorthand(
  value: string,
): readonly string[] | null {
  const components = splitTopLevelWhitespace(tokenizeCSS(value));
  if (components.length < 1 || components.length > 4) {
    return null;
  }
  const values = components.map((tokens) =>
    tokens.map((token) => token.raw).join(""),
  );
  const [top, second = top, third = top, fourth = second] = values;
  return [top ?? "", second ?? "", third ?? "", fourth ?? ""];
}

export function serializeFourSideShorthand(
  values: readonly string[],
): string | null {
  if (values.length !== 4) {
    return null;
  }
  const top = values[0] ?? "";
  const right = values[1] ?? "";
  const bottom = values[2] ?? "";
  const left = values[3] ?? "";
  if (left !== right) {
    return `${top} ${right} ${bottom} ${left}`;
  }
  if (bottom !== top) {
    return `${top} ${right} ${bottom}`;
  }
  return right === top ? top : `${top} ${right}`;
}

function expandPairShorthand(value: string): readonly string[] | null {
  const components = splitTopLevelWhitespace(tokenizeCSS(value));
  if (components.length < 1 || components.length > 2) {
    return null;
  }
  const first = components[0]?.map((token) => token.raw).join("") ?? "";
  const second = components[1]?.map((token) => token.raw).join("") ?? first;
  return [first, second];
}

function serializePairShorthand(values: readonly string[]): string | null {
  if (values.length !== 2) {
    return null;
  }
  const first = values[0] ?? "";
  const second = values[1] ?? "";
  return first === second ? first : `${first} ${second}`;
}

function expandBorderComponents(value: string): readonly string[] | null {
  const components = splitTopLevelWhitespace(tokenizeCSS(value));
  if (components.length < 1 || components.length > 3) {
    return null;
  }
  let width = "medium";
  let style = "none";
  let color = "currentcolor";
  let hasWidth = false;
  let hasStyle = false;
  let hasColor = false;
  for (const component of components) {
    const firstToken = component[0];
    const serialized = component.map((token) => token.raw).join("");
    const keyword =
      component.length === 1 && firstToken?.type === "ident"
        ? asciiLowercase(firstToken.value)
        : null;
    if (
      !hasWidth &&
      ((keyword !== null && BORDER_WIDTHS.has(keyword)) ||
        (component.length === 1 &&
          firstToken !== undefined &&
          validLength(firstToken)))
    ) {
      width = serialized;
      hasWidth = true;
    } else if (!hasStyle && keyword !== null && BORDER_STYLES.has(keyword)) {
      style = serialized;
      hasStyle = true;
    } else if (!hasColor && validColor(component)) {
      color = serialized;
      hasColor = true;
    } else {
      return null;
    }
  }
  return [width, style, color];
}

function serializeBorderComponents(values: readonly string[]): string | null {
  if (values.length !== 3) {
    return null;
  }
  const [width = "", style = "", color = ""] = values;
  const components = [
    width === "medium" ? "" : width,
    style === "none" ? "" : style,
    color === "currentcolor" ? "" : color,
  ].filter(Boolean);
  return components.length === 0 ? "medium" : components.join(" ");
}

function splitTopLevelWhitespace(tokens: readonly CSSToken[]): CSSToken[][] {
  const result: CSSToken[][] = [];
  let current: CSSToken[] = [];
  const stack: string[] = [];
  for (const token of trimWhitespace(tokens)) {
    if (token.type === "whitespace" && stack.length === 0) {
      if (current.length > 0) {
        result.push(current);
        current = [];
      }
      continue;
    }
    if (token.type === "function" || token.type === "open-paren") {
      stack.push("close-paren");
    } else if (token.type === "open-square") {
      stack.push("close-square");
    } else if (token.type === "open-curly") {
      stack.push("close-curly");
    } else if (token.type === stack.at(-1)) {
      stack.pop();
    }
    current.push(token);
  }
  if (current.length > 0) {
    result.push(current);
  }
  return result;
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

const DISPLAY_KEYWORDS = new Set([
  "none",
  "contents",
  "block",
  "inline",
  "run-in",
  "flow",
  "flow-root",
  "table",
  "flex",
  "grid",
  "ruby",
  "list-item",
  "inline-block",
  "inline-table",
  "inline-flex",
  "inline-grid",
  "table-row-group",
  "table-header-group",
  "table-footer-group",
  "table-row",
  "table-cell",
  "table-column-group",
  "table-column",
  "table-caption",
  "ruby-base",
  "ruby-text",
  "ruby-base-container",
  "ruby-text-container",
]);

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
  return name === "content"
    ? serialized.replace(
        /counter\(([^,()]+),\s*decimal\)/gu,
        (_match, counterName: string) => `counter(${counterName.trim()})`,
      )
    : serialized;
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
  if (
    tokens.some(
      (token) =>
        token.type === "function" &&
        ["var", "env"].includes(asciiLowercase(token.value)),
    )
  ) {
    return true;
  }
  const significant = tokens.filter((token) => token.type !== "whitespace");
  const keywords = significant.map((token) =>
    token.type === "ident" ? asciiLowercase(token.value) : null,
  );
  if (
    keywords.length === 1 &&
    typeof keywords[0] === "string" &&
    CSS_WIDE_KEYWORDS.has(keywords[0])
  ) {
    return true;
  }
  if (cssShorthandLonghands(name) !== null) {
    return expandCSSShorthand(name, value) !== null;
  }
  if (name === "outline-color" && value === "invert") {
    return true;
  }
  if (isColorProperty(name)) {
    return validColor(significant);
  }
  if (name === "font-size") {
    return validFontSize(significant);
  }
  if (name === "background-position") {
    return canonicalBackgroundPosition(value) !== null;
  }
  if (
    name === "font-family" &&
    significant.length === 1 &&
    significant[0]?.type === "string"
  ) {
    return true;
  }
  if (name === "z-index") {
    return (
      significant.length === 1 &&
      (significant[0]?.type === "number" ||
        (significant[0]?.type === "ident" &&
          asciiLowercase(significant[0].value) === "auto"))
    );
  }
  if (name === "width" && significant[0]?.type === "function") {
    return true;
  }
  if (name === "width" || name.startsWith("margin")) {
    const maximum = name === "margin" ? 4 : 1;
    return (
      significant.length >= 1 &&
      significant.length <= maximum &&
      significant.every(name === "width" ? validNonNegativeLength : validLength)
    );
  }
  if (name === "visibility") {
    if (keywords.some((keyword) => keyword === null)) {
      return false;
    }
    const values = keywords as string[];
    return (
      values.length === 1 &&
      ["visible", "hidden", "force-hidden", "collapse"].includes(
        values[0] ?? "",
      )
    );
  }
  if (name === "float") {
    if (keywords.some((keyword) => keyword === null)) {
      return false;
    }
    const values = keywords as string[];
    return (
      values.length === 1 &&
      ["left", "right", "none", "inline-start", "inline-end"].includes(
        values[0] ?? "",
      )
    );
  }
  if (name === "display") {
    return keywords.some((keyword) => keyword === null)
      ? false
      : validDisplay(keywords as string[]);
  }
  return true;
}

function validLength(token: CSSToken): boolean {
  return (
    token.type === "dimension" ||
    token.type === "percentage" ||
    (token.type === "number" && token.value === 0) ||
    (token.type === "ident" && asciiLowercase(token.value) === "auto")
  );
}

function validNonNegativeLength(token: CSSToken): boolean {
  return (
    validLength(token) &&
    (token.type === "dimension" ||
    token.type === "percentage" ||
    token.type === "number"
      ? token.value >= 0
      : true)
  );
}

function validFontSize(tokens: readonly CSSToken[]): boolean {
  const first = tokens[0];
  if (
    first?.type === "function" &&
    ["calc", "min", "max", "clamp"].includes(asciiLowercase(first.value))
  ) {
    return isValidCSSMathLength(tokens);
  }
  if (tokens.length !== 1) {
    return false;
  }
  const token = first;
  return (
    (token?.type === "dimension" && token.value >= 0) ||
    (token?.type === "percentage" && token.value >= 0) ||
    (token?.type === "number" && token.value === 0) ||
    (token?.type === "ident" &&
      [
        "xx-small",
        "x-small",
        "small",
        "medium",
        "large",
        "x-large",
        "xx-large",
        "xxx-large",
        "larger",
        "smaller",
      ].includes(asciiLowercase(token.value)))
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

function validDisplay(values: readonly string[]): boolean {
  if (values.length === 1) {
    return DISPLAY_KEYWORDS.has(values[0] ?? "");
  }
  if (
    values.length < 2 ||
    values.length > 3 ||
    new Set(values).size !== values.length
  ) {
    return false;
  }
  const outside = values.filter((value) =>
    ["block", "inline", "run-in"].includes(value),
  );
  const inside = values.filter((value) =>
    ["flow", "flow-root", "table", "flex", "grid", "ruby"].includes(value),
  );
  if (values.includes("list-item")) {
    return (
      outside.length <= 1 &&
      inside.length <= 1 &&
      inside.every((value) => value === "flow" || value === "flow-root") &&
      outside.length + inside.length + 1 === values.length
    );
  }
  return outside.length === 1 && inside.length === 1 && values.length === 2;
}
