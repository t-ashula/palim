import {
  allPropertyDefinitions,
  CSS_LONGHAND_PROPERTIES,
  definitionForProperty,
  grammarKeywords,
} from "./definitions.js";
import type { CSSToken } from "./syntax.js";
import { tokenizeCSS } from "./syntax.js";

interface Algorithm {
  readonly longhands: readonly string[];
  readonly expand: (value: string) => readonly string[] | null;
  readonly serialize: (values: readonly string[]) => string | null;
}

const algorithms = new Map<string, Algorithm>();
const cssWideKeywords = new Set([
  "initial",
  "inherit",
  "unset",
  "revert",
  "revert-layer",
]);

for (const definition of allPropertyDefinitions()) {
  if (definition.kind !== "shorthand") {
    continue;
  }
  if (
    definition.grammar.kind === "repeat" &&
    definition.grammar.min === 1 &&
    definition.grammar.max === definition.longhands.length &&
    (definition.longhands.length === 2 || definition.longhands.length === 4)
  ) {
    const four = definition.longhands.length === 4;
    algorithms.set(definition.name, {
      longhands: definition.longhands,
      expand: four ? expandFour : expandPair,
      serialize: four ? serializeFour : serializePair,
    });
  }
  if (
    (definition.grammar.kind === "all" || definition.grammar.kind === "any") &&
    definition.longhands.length === 3 &&
    definition.longhands.every((name, index) =>
      name.endsWith(["-width", "-style", "-color"][index] ?? ""),
    )
  ) {
    const groups = definition.longhands.map((name) => flattenLonghands(name));
    algorithms.set(definition.name, borderAlgorithm(groups));
  }
}

const allLonghands = CSS_LONGHAND_PROPERTIES.filter(
  (name) => name !== "direction" && name !== "unicode-bidi",
);
algorithms.set("all", {
  longhands: allLonghands,
  expand: (value) =>
    cssWideKeywords.has(value.toLowerCase())
      ? allLonghands.map(() => value)
      : null,
  serialize: serializeEqual,
});

algorithms.set("background", {
  longhands: [
    "background-color",
    "background-image",
    "background-position",
    "background-size",
    "background-repeat",
    "background-attachment",
  ],
  expand: (value) =>
    validColor(trimWhitespace(tokenizeCSS(value)))
      ? [value, "none", "0% 0%", "auto auto", "repeat", "scroll"]
      : null,
  serialize: (values) =>
    values.length === 6 &&
    values[1] === "none" &&
    values[2] === "0% 0%" &&
    values[3] === "auto auto" &&
    values[4] === "repeat" &&
    values[5] === "scroll"
      ? (values[0] ?? null)
      : null,
});

algorithms.set("font", {
  longhands: [
    "font-style",
    "font-variant",
    "font-weight",
    "font-size",
    "line-height",
    "font-family",
  ],
  expand: expandFont,
  serialize: serializeFont,
});

algorithms.set("flex", {
  longhands: ["flex-grow", "flex-shrink", "flex-basis"],
  expand: (value) => {
    const values = value.trim().split(/\s+/u);
    if (values.length === 1 && values[0] === "0") {
      return ["0", "1", "0px"];
    }
    return values.length === 3 ? values : null;
  },
  serialize: (values) => (values.length === 3 ? values.join(" ") : null),
});

export function cssShorthandLonghands(name: string): readonly string[] | null {
  return algorithms.get(name)?.longhands ?? null;
}

export function expandCSSShorthand(
  name: string,
  value: string,
): readonly string[] | null {
  const algorithm = algorithms.get(name);
  if (algorithm === undefined) {
    return null;
  }
  if (cssWideKeywords.has(value.toLowerCase())) {
    return algorithm.longhands.map(() => value);
  }
  return algorithm.expand(value);
}

export function serializeCSSShorthand(
  name: string,
  values: readonly string[],
): string | null {
  if (values.some((value) => cssWideKeywords.has(value.toLowerCase()))) {
    return serializeEqual(values);
  }
  return algorithms.get(name)?.serialize(values) ?? null;
}

function flattenLonghands(name: string, seen = new Set<string>()): string[] {
  if (seen.has(name)) {
    throw new Error(`Cyclic CSS shorthand ${name}`);
  }
  const definition = definitionForProperty(name);
  if (definition?.kind !== "shorthand") {
    return [name];
  }
  const next = new Set(seen);
  next.add(name);
  return definition.longhands.flatMap((longhand) =>
    flattenLonghands(longhand, next),
  );
}

function expandFour(value: string): readonly string[] | null {
  const components = splitWhitespace(tokenizeCSS(value));
  if (components.length < 1 || components.length > 4) {
    return null;
  }
  const values = components.map(serializeTokens);
  const [top = "", right = top, bottom = top, left = right] = values;
  return [top, right, bottom, left];
}

function serializeFour(values: readonly string[]): string | null {
  if (values.length !== 4) {
    return null;
  }
  const [top = "", right = "", bottom = "", left = ""] = values;
  if (left !== right) {
    return `${top} ${right} ${bottom} ${left}`;
  }
  if (bottom !== top) {
    return `${top} ${right} ${bottom}`;
  }
  return right === top ? top : `${top} ${right}`;
}

function expandPair(value: string): readonly string[] | null {
  const components = splitWhitespace(tokenizeCSS(value));
  if (components.length < 1 || components.length > 2) {
    return null;
  }
  const first = serializeTokens(components[0] ?? []);
  return [first, serializeTokens(components[1] ?? components[0] ?? [])];
}

function serializePair(values: readonly string[]): string | null {
  if (values.length !== 2) {
    return null;
  }
  return values[0] === values[1] ? (values[0] ?? "") : values.join(" ");
}

function borderAlgorithm(groups: readonly (readonly string[])[]): Algorithm {
  const longhands = groups.flat();
  return {
    longhands,
    expand: (value) => {
      const components = expandBorder(value);
      return components === null
        ? null
        : groups.flatMap((group, index) =>
            Array<string>(group.length).fill(components[index] ?? ""),
          );
    },
    serialize: (values) => {
      let offset = 0;
      const components = groups.map((group) => {
        const current = values.slice(offset, offset + group.length);
        offset += group.length;
        return group.length === 4
          ? serializeFour(current)
          : serializeEqual(current);
      });
      return components.every(
        (component) => component !== null && !component.includes(" "),
      )
        ? serializeBorder(components as readonly string[])
        : null;
    },
  };
}

const borderStyles = grammarKeywords("line-style");
const borderWidths = grammarKeywords("line-width");

function expandBorder(value: string): readonly string[] | null {
  const components = splitWhitespace(tokenizeCSS(value));
  if (components.length < 1 || components.length > 3) {
    return null;
  }
  let width = "medium";
  let style = "none";
  let color = "currentcolor";
  let widthSet = false;
  let styleSet = false;
  let colorSet = false;
  for (const component of components) {
    const token = component[0];
    const text = serializeTokens(component);
    const keyword =
      component.length === 1 && token?.type === "ident"
        ? token.value.toLowerCase()
        : null;
    if (
      !widthSet &&
      ((keyword !== null && borderWidths.has(keyword)) ||
        (component.length === 1 && token !== undefined && validLength(token)))
    ) {
      width = text;
      widthSet = true;
    } else if (!styleSet && keyword !== null && borderStyles.has(keyword)) {
      style = text;
      styleSet = true;
    } else if (!colorSet && validColor(component)) {
      color = text;
      colorSet = true;
    } else {
      return null;
    }
  }
  return [width, style, color];
}

function serializeBorder(values: readonly string[]): string | null {
  if (values.length !== 3) {
    return null;
  }
  const [width = "", style = "", color = ""] = values;
  return (
    [
      width === "medium" ? "" : width,
      style === "none" ? "" : style,
      color === "currentcolor" ? "" : color,
    ]
      .filter(Boolean)
      .join(" ") || "none"
  );
}

function expandFont(value: string): readonly string[] | null {
  if (cssWideKeywords.has(value.toLowerCase())) {
    return Array<string>(6).fill(value);
  }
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
    const keyword = component.toLowerCase();
    if (keyword === "" || keyword === "normal") {
      continue;
    }
    if (["italic", "oblique"].includes(keyword) && style === "normal") {
      style = component;
    } else if (keyword === "small-caps" && variant === "normal") {
      variant = component;
    } else if (
      ["bold", "bolder", "lighter"].includes(keyword) ||
      /^[1-9]00$/u.test(keyword)
    ) {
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

function serializeFont(values: readonly string[]): string | null {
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
    .filter(Boolean)
    .join(" ");
}

function splitWhitespace(tokens: readonly CSSToken[]): CSSToken[][] {
  const result: CSSToken[][] = [];
  let current: CSSToken[] = [];
  let depth = 0;
  for (const token of trimWhitespace(tokens)) {
    if (token.type === "function" || token.type === "open-paren") {
      depth += 1;
    }
    if (token.type === "close-paren") {
      depth -= 1;
    }
    if (token.type === "whitespace" && depth === 0) {
      if (current.length > 0) {
        result.push(current);
      }
      current = [];
    } else {
      current.push(token);
    }
  }
  if (current.length > 0) {
    result.push(current);
  }
  return result;
}

function trimWhitespace(tokens: readonly CSSToken[]): readonly CSSToken[] {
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

function serializeTokens(tokens: readonly CSSToken[]): string {
  return tokens.map((token) => token.raw).join("");
}

function serializeEqual(values: readonly string[]): string | null {
  const first = values[0];
  return first !== undefined && values.every((value) => value === first)
    ? first
    : null;
}

function validLength(token: CSSToken): boolean {
  return (
    token.type === "dimension" ||
    token.type === "percentage" ||
    (token.type === "number" && token.value === 0)
  );
}

function validColor(tokens: readonly CSSToken[]): boolean {
  const token = tokens[0];
  return (
    tokens.length > 0 &&
    (token?.type === "hash" ||
      token?.type === "ident" ||
      (token?.type === "function" &&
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
          "color-mix",
        ].includes(token.value.toLowerCase())))
  );
}
