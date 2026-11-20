import type { CSSToken } from "./css-syntax.js";
import { tokenizeCSS } from "./css-syntax.js";
import { asciiLowercase } from "./dom/conversions.js";

export const STANDARD_CSS_PROPERTIES = [
  "all",
  "alignment-baseline",
  "background",
  "background-attachment",
  "background-color",
  "background-image",
  "background-position",
  "background-repeat",
  "border",
  "border-collapse",
  "border-bottom",
  "border-bottom-color",
  "border-bottom-left-radius",
  "border-bottom-right-radius",
  "border-bottom-style",
  "border-bottom-width",
  "border-color",
  "border-left",
  "border-left-color",
  "border-left-style",
  "border-left-width",
  "border-radius",
  "border-right",
  "border-right-color",
  "border-right-style",
  "border-right-width",
  "border-spacing",
  "border-style",
  "border-top",
  "border-top-color",
  "border-top-left-radius",
  "border-top-right-radius",
  "border-top-style",
  "border-top-width",
  "border-width",
  "bottom",
  "caption-side",
  "clear",
  "clip",
  "color",
  "content",
  "counter-increment",
  "counter-reset",
  "cursor",
  "direction",
  "display",
  "empty-cells",
  "float",
  "font",
  "font-family",
  "font-size",
  "font-style",
  "font-variant",
  "font-weight",
  "height",
  "left",
  "letter-spacing",
  "line-height",
  "list-style",
  "list-style-image",
  "list-style-position",
  "list-style-type",
  "margin",
  "margin-bottom",
  "margin-left",
  "margin-right",
  "margin-top",
  "max-height",
  "max-width",
  "min-height",
  "min-width",
  "opacity",
  "orphans",
  "outline",
  "outline-color",
  "outline-style",
  "outline-width",
  "overflow",
  "overflow-x",
  "overflow-y",
  "page-break-after",
  "page-break-before",
  "page-break-inside",
  "padding",
  "padding-block",
  "padding-block-end",
  "padding-block-start",
  "padding-bottom",
  "padding-inline",
  "padding-inline-end",
  "padding-inline-start",
  "padding-left",
  "padding-right",
  "padding-top",
  "position",
  "right",
  "src",
  "table-layout",
  "text-align",
  "text-decoration",
  "text-indent",
  "text-transform",
  "top",
  "unicode-bidi",
  "unicode-range",
  "vertical-align",
  "visibility",
  "white-space",
  "width",
  "widows",
  "word-spacing",
  "z-index",
] as const;
const SUPPORTED_PROPERTIES = new Set<string>(STANDARD_CSS_PROPERTIES);

const FOUR_SIDE_SHORTHANDS = new Map<string, readonly string[]>([
  ["margin", ["margin-top", "margin-right", "margin-bottom", "margin-left"]],
  [
    "padding",
    ["padding-top", "padding-right", "padding-bottom", "padding-left"],
  ],
  [
    "border-color",
    [
      "border-top-color",
      "border-right-color",
      "border-bottom-color",
      "border-left-color",
    ],
  ],
  [
    "border-style",
    [
      "border-top-style",
      "border-right-style",
      "border-bottom-style",
      "border-left-style",
    ],
  ],
  [
    "border-width",
    [
      "border-top-width",
      "border-right-width",
      "border-bottom-width",
      "border-left-width",
    ],
  ],
]);
export const CSS_FOUR_SIDE_SHORTHANDS = [...FOUR_SIDE_SHORTHANDS.keys()];

export function cssShorthandLonghands(name: string): readonly string[] | null {
  return FOUR_SIDE_SHORTHANDS.get(name) ?? null;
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
const BASIC_COLOR_KEYWORDS = new Set([
  "aqua",
  "black",
  "blue",
  "fuchsia",
  "gray",
  "green",
  "lime",
  "maroon",
  "navy",
  "olive",
  "orange",
  "purple",
  "red",
  "silver",
  "teal",
  "white",
  "yellow",
]);
const WIDE_KEYWORDS = new Set([
  "initial",
  "inherit",
  "unset",
  "revert",
  "revert-layer",
]);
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
      : tokens.map((token) => token.raw).join("");
  return isValidCSSPropertyValue(name, tokens, value)
    ? { value, important }
    : null;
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
    WIDE_KEYWORDS.has(keywords[0])
  ) {
    return true;
  }
  if (name === "color" || name === "background-color") {
    return validColor(significant);
  }
  if (name === "font-size") {
    return validFontSize(significant);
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
      significant.every(validLength)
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

function validFontSize(tokens: readonly CSSToken[]): boolean {
  if (tokens.length !== 1) {
    return false;
  }
  const token = tokens[0];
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
  if (tokens.length !== 1) {
    return false;
  }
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
    return true;
  }
  if (token?.type === "ident") {
    const keyword = asciiLowercase(token.value);
    return (
      keyword === "currentcolor" ||
      keyword === "transparent" ||
      BASIC_COLOR_KEYWORDS.has(keyword)
    );
  }
  return (
    token?.type === "hash" &&
    /^(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/iu.test(token.value)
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
