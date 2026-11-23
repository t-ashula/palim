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
  readonly expand: (value: string) => ReadonlyMap<string, string> | null;
  readonly serialize: (values: ReadonlyMap<string, string>) => string | null;
}

const algorithms = new Map<string, Algorithm>();
const componentLonghands = new Map<string, readonly string[]>();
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
      expand: (value) => {
        const values = four ? expandFour(value) : expandPair(value);
        return values === null
          ? null
          : mapLonghandValues(definition.longhands, values);
      },
      serialize: (values) => {
        const components = definition.longhands.map((name) => values.get(name));
        return components.some((value) => value === undefined)
          ? null
          : four
            ? serializeFour(components as string[])
            : serializePair(components as string[]);
      },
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
      ? new Map(allLonghands.map((name) => [name, value]))
      : null,
  serialize: (values) => serializeEqual([...values.values()]),
});

algorithms.set("background", {
  longhands: [
    "background-color",
    "background-image",
    "background-position-x",
    "background-position-y",
    "background-size",
    "background-repeat",
    "background-attachment",
    "background-origin",
    "background-clip",
  ],
  expand: expandBackground,
  serialize: (values) =>
    values.get("background-image") === "none" &&
    values.get("background-position-x") === "0%" &&
    values.get("background-position-y") === "0%" &&
    values.get("background-size") === "auto auto" &&
    values.get("background-repeat") === "repeat" &&
    values.get("background-attachment") === "scroll" &&
    values.get("background-origin") === "padding-box" &&
    values.get("background-clip") === "border-box"
      ? (values.get("background-color") ?? null)
      : null,
});

algorithms.set("background-position", {
  longhands: ["background-position-x", "background-position-y"],
  expand: (value) => {
    const position = expandBackgroundPosition(value);
    return position === null
      ? null
      : new Map([
          ["background-position-x", position.x],
          ["background-position-y", position.y],
        ]);
  },
  serialize: (values) => {
    const x = values.get("background-position-x");
    const y = values.get("background-position-y");
    return x === undefined || y === undefined ? null : `${x} ${y}`;
  },
});

const fontLonghands = [
  "font-style",
  "font-variant",
  "font-weight",
  "font-size",
  "line-height",
  "font-family",
] as const;
algorithms.set("font", {
  longhands: fontLonghands,
  expand: (value) => {
    const values = expandFont(value);
    return values === null ? null : mapLonghandValues(fontLonghands, values);
  },
  serialize: (values) =>
    serializeFont(fontLonghands.map((name) => values.get(name) ?? "")),
});

algorithms.set("flex", {
  longhands: ["flex-grow", "flex-shrink", "flex-basis"],
  expand: (value) => {
    const values = value.trim().split(/\s+/u);
    if (values.length === 1 && values[0] === "0") {
      return new Map([
        ["flex-grow", "0"],
        ["flex-shrink", "1"],
        ["flex-basis", "0px"],
      ]);
    }
    return values.length === 3
      ? mapLonghandValues(["flex-grow", "flex-shrink", "flex-basis"], values)
      : null;
  },
  serialize: (values) => {
    const grow = values.get("flex-grow");
    const shrink = values.get("flex-shrink");
    const basis = values.get("flex-basis");
    return grow === undefined || shrink === undefined || basis === undefined
      ? null
      : `${grow} ${shrink} ${basis}`;
  },
});

const whiteSpaceLonghands = ["white-space-collapse", "text-wrap-mode"] as const;
algorithms.set("white-space", {
  longhands: whiteSpaceLonghands,
  expand: (value) => {
    const longhands = (() => {
      switch (value.toLowerCase()) {
        case "normal":
          return ["collapse", "wrap"];
        case "pre":
          return ["preserve", "nowrap"];
        case "pre-wrap":
          return ["preserve", "wrap"];
        case "pre-line":
          return ["preserve-breaks", "wrap"];
        case "nowrap":
          return ["collapse", "nowrap"];
        case "break-spaces":
          return ["break-spaces", "wrap"];
        default:
          return null;
      }
    })();
    return longhands === null
      ? null
      : mapLonghandValues(whiteSpaceLonghands, longhands);
  },
  serialize: (values) => {
    const collapse = values.get("white-space-collapse");
    const wrap = values.get("text-wrap-mode");
    const keyword = new Map([
      ["collapse wrap", "normal"],
      ["preserve nowrap", "pre"],
      ["preserve wrap", "pre-wrap"],
      ["preserve-breaks wrap", "pre-line"],
      ["collapse nowrap", "nowrap"],
      ["break-spaces wrap", "break-spaces"],
    ]).get(`${collapse ?? ""} ${wrap ?? ""}`);
    return keyword ?? null;
  },
});

export function cssShorthandLonghands(name: string): readonly string[] | null {
  return algorithms.get(name)?.longhands ?? null;
}

export function cssShorthandComponentLonghands(
  name: string,
): readonly string[] | null {
  if (!algorithms.has(name)) {
    return null;
  }
  const cached = componentLonghands.get(name);
  if (cached !== undefined) {
    return cached;
  }
  const longhands = flattenLonghands(name);
  componentLonghands.set(name, longhands);
  return longhands;
}

export function expandCSSShorthand(
  name: string,
  value: string,
): ReadonlyMap<string, string> | null {
  const algorithm = algorithms.get(name);
  if (algorithm === undefined) {
    return null;
  }
  if (cssWideKeywords.has(value.toLowerCase())) {
    return new Map(algorithm.longhands.map((longhand) => [longhand, value]));
  }
  return algorithm.expand(value);
}

export function serializeCSSShorthand(
  name: string,
  values: ReadonlyMap<string, string>,
): string | null {
  if (
    [...values.values()].some((value) =>
      cssWideKeywords.has(value.toLowerCase()),
    )
  ) {
    return serializeEqual([...values.values()]);
  }
  return algorithms.get(name)?.serialize(values) ?? null;
}

function flattenLonghands(name: string, seen = new Set<string>()): string[] {
  if (seen.has(name)) {
    throw new Error(`Cyclic CSS shorthand ${name}`);
  }
  const definition = definitionForProperty(name);
  if (definition?.kind !== "shorthand") {
    return [definition?.name ?? name];
  }
  const next = new Set(seen);
  next.add(name);
  return definition.longhands.flatMap((longhand) =>
    flattenLonghands(longhand, next),
  );
}

function expandBackground(value: string): ReadonlyMap<string, string> | null {
  const tokens = trimWhitespace(tokenizeCSS(value));
  if (validColor(tokens)) {
    return new Map([
      ["background-color", value],
      ["background-image", "none"],
      ["background-position-x", "0%"],
      ["background-position-y", "0%"],
      ["background-size", "auto auto"],
      ["background-repeat", "repeat"],
      ["background-attachment", "scroll"],
      ["background-origin", "padding-box"],
      ["background-clip", "border-box"],
    ]);
  }
  const components = splitWhitespace(tokens);
  const image = components[0];
  if (
    image?.[0]?.type !== "function" ||
    !["linear-gradient", "radial-gradient"].includes(
      image[0].value.toLowerCase(),
    )
  ) {
    return null;
  }
  const position = expandBackgroundPosition(
    components.slice(1).map(serializeTokens).join(" "),
  );
  if (position === null) {
    return null;
  }
  return new Map([
    ["background-image", serializeTokens(image)],
    ["background-position-x", position.x],
    ["background-position-y", position.y],
    ["background-size", "auto auto"],
    ["background-repeat", "repeat"],
    ["background-attachment", "scroll"],
    ["background-origin", "padding-box"],
    ["background-clip", "border-box"],
    ["background-color", "transparent"],
  ]);
}

function expandBackgroundPosition(
  value: string,
): { readonly x: string; readonly y: string } | null {
  const components = splitWhitespace(tokenizeCSS(value)).map(serializeTokens);
  if (components.length < 1 || components.length > 4) {
    return null;
  }
  if (components.length === 4) {
    const [first = "", second = "", third = "", fourth = ""] = components;
    return first === "top" || first === "bottom"
      ? { x: `${third} ${fourth}`, y: `${first} ${second}` }
      : { x: `${first} ${second}`, y: `${third} ${fourth}` };
  }
  if (components.length === 3) {
    return null;
  }
  const [first = "", second] = components;
  if (second === undefined) {
    return first === "top" || first === "bottom"
      ? { x: "center", y: first }
      : { x: first, y: "center" };
  }
  return first === "top" || first === "bottom"
    ? { x: second, y: first }
    : { x: first, y: second };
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
        : new Map(
            groups.flatMap((group, index) =>
              group.map((name) => [name, components[index] ?? ""] as const),
            ),
          );
    },
    serialize: (values) => {
      const components = groups.map((group) => {
        const current = group.map((name) => values.get(name) ?? "");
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

function mapLonghandValues(
  longhands: readonly string[],
  values: readonly string[],
): ReadonlyMap<string, string> {
  return new Map(
    longhands.map((longhand, index) => [longhand, values[index] ?? ""]),
  );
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
