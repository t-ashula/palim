export type CSSRuleData =
  | {
      readonly kind: "style";
      readonly selector: string;
      readonly declarations: string;
    }
  | {
      readonly kind: "import";
      readonly href: string;
      readonly media: string;
      readonly layerName: string | null;
      readonly supportsText: string | null;
    }
  | {
      readonly kind: "group";
      readonly name: "media" | "supports" | "container" | "scope" | "layer";
      readonly prelude: string;
      readonly block: string;
    }
  | { readonly kind: "layer-statement"; readonly names: readonly string[] }
  | {
      readonly kind: "keyframes";
      readonly name: string;
      readonly block: string;
    }
  | { readonly kind: "font-face"; readonly declarations: string }
  | {
      readonly kind: "page";
      readonly selector: string;
      readonly declarations: string;
    }
  | {
      readonly kind: "counter-style";
      readonly name: string;
      readonly declarations: string;
    }
  | {
      readonly kind: "font-feature-values";
      readonly fontFamily: string;
      readonly declarations: string;
    }
  | {
      readonly kind: "namespace";
      readonly namespaceURI: string;
      readonly prefix: string;
    }
  | { readonly kind: "unknown"; readonly cssText: string };

export interface CSSKeyframeRuleData {
  readonly keyText: string;
  readonly declarations: string;
}

export function parseCSSRuleList(
  source: string,
  options: {
    readonly nested?: boolean;
    readonly ignoreImportRules?: boolean;
  } = {},
): CSSRuleData[] {
  const rules: CSSRuleData[] = [];
  let start = 0;
  let depth = 0;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (character === "{") {
      depth += 1;
    } else if (character === ";" && depth === 0) {
      appendRule(rules, source.slice(start, index + 1), options);
      start = index + 1;
    } else if (character === "}") {
      depth -= 1;
      if (depth === 0) {
        appendRule(rules, source.slice(start, index + 1), options);
        start = index + 1;
      }
    }
  }
  return rules;
}

export function parseCSSRule(
  source: string,
  options: { readonly nested?: boolean } = {},
): CSSRuleData | null {
  const text = source.trim();
  const nested = options.nested === true;
  if (!nested && /^@import\b/iu.test(text)) {
    return parseImportRule(text);
  }
  for (const name of [
    "media",
    "supports",
    "container",
    "scope",
    "layer",
  ] as const) {
    const prefix = `@${name}`;
    if (text.toLowerCase().startsWith(prefix) && hasBalancedBlock(text)) {
      const opening = text.indexOf("{");
      return {
        kind: "group",
        name,
        prelude: text.slice(prefix.length, opening).trim(),
        block: text.slice(opening + 1, -1).trim(),
      };
    }
  }
  if (/^@layer\b/iu.test(text) && /;\s*$/u.test(text)) {
    const names = text
      .replace(/^@layer\s*/iu, "")
      .replace(/;\s*$/u, "")
      .split(",")
      .map((name) => name.trim());
    return names.length > 0 && names.every(isCSSIdentifier)
      ? { kind: "layer-statement", names }
      : null;
  }
  if (/^@(?:-webkit-)?keyframes\b/iu.test(text) && hasBalancedBlock(text)) {
    const opening = text.indexOf("{");
    const name = normalizeCSSKeyframesName(
      text.slice(0, opening).replace(/^@(?:-webkit-)?keyframes\s*/iu, ""),
    );
    return name === null
      ? null
      : { kind: "keyframes", name, block: text.slice(opening + 1, -1).trim() };
  }
  if (/^@font-face\b/iu.test(text) && hasBalancedBlock(text)) {
    const opening = text.indexOf("{");
    return text.slice("@font-face".length, opening).trim() === ""
      ? { kind: "font-face", declarations: text.slice(opening + 1, -1).trim() }
      : null;
  }
  if (/^@page(?:\s|\{|$)/iu.test(text) && hasBalancedBlock(text)) {
    const opening = text.indexOf("{");
    const selector = text.slice("@page".length, opening).trim();
    const serializedSelector =
      selector === "" ? "" : serializeCSSPageSelector(selector);
    return serializedSelector !== null
      ? {
          kind: "page",
          selector: serializedSelector,
          declarations: text.slice(opening + 1, -1).trim(),
        }
      : null;
  }
  if (/^@counter-style\b/iu.test(text) && hasBalancedBlock(text)) {
    const opening = text.indexOf("{");
    const name = text.slice("@counter-style".length, opening).trim();
    return isCSSIdentifier(name)
      ? {
          kind: "counter-style",
          name,
          declarations: text.slice(opening + 1, -1).trim(),
        }
      : null;
  }
  if (/^@font-feature-values\b/iu.test(text) && hasBalancedBlock(text)) {
    const opening = text.indexOf("{");
    const fontFamily = text
      .slice("@font-feature-values".length, opening)
      .trim();
    return fontFamily === ""
      ? null
      : {
          kind: "font-feature-values",
          fontFamily,
          declarations: text.slice(opening + 1, -1).trim(),
        };
  }
  if (!nested && /^@namespace\b/iu.test(text)) {
    return parseNamespaceRule(text);
  }
  if (text.startsWith("@") && hasBalancedBlock(text)) {
    return { kind: "unknown", cssText: text };
  }
  if (!hasBalancedBlock(text)) {
    return null;
  }
  const opening = text.indexOf("{");
  const selector = text.slice(0, opening).trim();
  return selector.startsWith("@") || !isValidCSSStyleRuleSelector(selector)
    ? null
    : {
        kind: "style",
        selector,
        declarations: text.slice(opening + 1, -1).trim(),
      };
}

export function parseCSSKeyframeRuleList(
  source: string,
): CSSKeyframeRuleData[] {
  const rules: CSSKeyframeRuleData[] = [];
  let start = 0;
  let depth = 0;
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === "{") {
      depth += 1;
    } else if (source[index] === "}" && --depth === 0) {
      const rule = parseCSSKeyframeRule(source.slice(start, index + 1));
      if (rule !== null) {
        rules.push(rule);
      }
      start = index + 1;
    }
  }
  return rules;
}

export function parseCSSKeyframeRule(
  source: string,
): CSSKeyframeRuleData | null {
  const text = source.trim();
  if (!hasBalancedBlock(text)) {
    return null;
  }
  const opening = text.indexOf("{");
  const keyText = serializeCSSKeyframeSelector(text.slice(0, opening));
  return keyText === null
    ? null
    : { keyText, declarations: text.slice(opening + 1, -1).trim() };
}

export function isValidCSSStyleRuleSelector(selector: string): boolean {
  if (
    selector === "" ||
    /[{};]/u.test(selector) ||
    /(^|,)\s*(?:[!0-9]|$)/u.test(selector)
  ) {
    return false;
  }
  let parentheses = 0;
  let brackets = 0;
  for (const character of selector) {
    if (character === "(") {
      parentheses += 1;
    } else if (character === ")") {
      parentheses -= 1;
    } else if (character === "[") {
      brackets += 1;
    } else if (character === "]") {
      brackets -= 1;
    }
    if (parentheses < 0 || brackets < 0) {
      return false;
    }
  }
  return parentheses === 0 && brackets === 0;
}

function appendRule(
  rules: CSSRuleData[],
  source: string,
  options: { readonly nested?: boolean; readonly ignoreImportRules?: boolean },
): void {
  const text = source.trim();
  if (options.ignoreImportRules === true && /^@import\b/iu.test(text)) {
    return;
  }
  const rule = parseCSSRule(text, options);
  if (rule !== null) {
    rules.push(rule);
  }
}

function parseNamespaceRule(source: string): CSSRuleData | null {
  if (!/;\s*$/u.test(source)) {
    return null;
  }
  const prelude = source
    .replace(/^@namespace\s*/iu, "")
    .replace(/;\s*$/u, "")
    .trim();
  const match =
    /^(?:(-?[_a-z][-_a-z0-9]*)\s+)?(?:url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]+))\s*\)|"([^"]*)"|'([^']*)')$/iu.exec(
      prelude,
    );
  if (match === null) {
    return null;
  }
  return {
    kind: "namespace",
    prefix: match[1] ?? "",
    namespaceURI:
      match[2] ?? match[3] ?? match[4] ?? match[5] ?? match[6] ?? "",
  };
}

function parseImportRule(source: string): CSSRuleData | null {
  const prelude = source
    .replace(/^@import\s*/iu, "")
    .replace(/;\s*$/u, "")
    .trim();
  const url = consumeImportURL(prelude);
  if (url === null) {
    return null;
  }
  let modifiers = prelude.slice(url.end).trim();
  let layerName: string | null = null;
  let invalidLayer = false;
  if (/^layer(?:\s|$)/iu.test(modifiers)) {
    layerName = "";
    modifiers = modifiers.slice("layer".length).trim();
  } else if (/^layer\(/iu.test(modifiers)) {
    const layer = consumeFunction(modifiers, "layer");
    const name = layer?.value.trim() ?? "";
    if (
      layer !== null &&
      /^[-_a-z][-_a-z0-9]*(?:\.[-_a-z][-_a-z0-9]*)*$/iu.test(name)
    ) {
      layerName = name;
      modifiers = modifiers.slice(layer.end).trim();
    } else if (layer !== null) {
      invalidLayer = true;
      modifiers = modifiers.slice(layer.end).trim();
    }
  }
  let supportsText: string | null = null;
  if (invalidLayer) {
    const comma = modifiers.indexOf(",");
    modifiers = `not all${comma < 0 ? "" : modifiers.slice(comma)}`;
  } else if (/^supports\(/iu.test(modifiers)) {
    const supports = consumeFunction(modifiers, "supports");
    if (supports !== null && supports.value.trim() !== "") {
      supportsText = supports.value.trim();
      modifiers = modifiers.slice(supports.end).trim();
    }
  }
  return {
    kind: "import",
    href: url.value,
    media: modifiers,
    layerName,
    supportsText,
  };
}

function consumeImportURL(
  source: string,
): { readonly value: string; readonly end: number } | null {
  const quote = source[0];
  if (quote === '"' || quote === "'") {
    let value = "";
    for (let index = 1; index < source.length; index += 1) {
      if (source[index] === quote) {
        return { value, end: index + 1 };
      }
      if (source[index] === "\\" && index + 1 < source.length) {
        index += 1;
      }
      value += source[index] ?? "";
    }
    return null;
  }
  const url = consumeFunction(source, "url");
  if (url === null) {
    return null;
  }
  const value = url.value.trim();
  const first = value[0];
  const unquoted =
    (first === '"' || first === "'") && value.at(-1) === first
      ? value.slice(1, -1)
      : value;
  return unquoted === "" ? null : { value: unquoted, end: url.end };
}

function consumeFunction(
  source: string,
  name: string,
): { readonly value: string; readonly end: number } | null {
  const opening = name.length;
  if (
    source.slice(0, name.length).toLowerCase() !== name ||
    source[opening] !== "("
  ) {
    return null;
  }
  let depth = 1;
  let quote: string | null = null;
  for (let index = opening + 1; index < source.length; index += 1) {
    const character = source[index];
    if (quote !== null) {
      if (character === "\\") {
        index += 1;
      } else if (character === quote) {
        quote = null;
      }
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === "(") {
      depth += 1;
    } else if (character === ")" && --depth === 0) {
      return { value: source.slice(opening + 1, index), end: index + 1 };
    }
  }
  return null;
}

export function serializeCSSKeyframeSelector(source: string): string | null {
  const selectors = source.split(",").map((selector) => selector.trim());
  if (selectors.length === 0 || selectors.some((selector) => selector === "")) {
    return null;
  }
  const serialized: string[] = [];
  for (const selector of selectors) {
    const lower = selector.toLowerCase();
    if (lower === "from") {
      serialized.push("0%");
      continue;
    }
    if (lower === "to") {
      serialized.push("100%");
      continue;
    }
    const match = /^([+-]?(?:(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?))%$/iu.exec(
      selector,
    );
    if (match === null) {
      return null;
    }
    const percentage = Number(match[1]);
    if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
      return null;
    }
    serialized.push(`${String(percentage)}%`);
  }
  return serialized.join(", ");
}

export function normalizeCSSKeyframesName(source: string): string | null {
  const name = source.trim();
  const match = /^(?:"([^"]*)"|'([^']*)')$/u.exec(name);
  if (match !== null) {
    const value = match[1] ?? match[2] ?? "";
    return isCSSIdentifier(value) ? value : name;
  }
  return isCSSIdentifier(name) ? name : null;
}

export function serializeCSSKeyframesName(name: string): string {
  return /^(?:none|default|initial|inherit|unset|revert|revert-layer)$/iu.test(
    name,
  )
    ? serializeCSSString(name)
    : name;
}

function serializeCSSString(value: string): string {
  let serialized = '"';
  for (const character of value) {
    const codePoint = character.codePointAt(0) ?? 0;
    if (character === '"' || character === "\\") {
      serialized += `\\${character}`;
    } else if (
      codePoint === 0 ||
      (codePoint >= 0x1 && codePoint <= 0x1f) ||
      codePoint === 0x7f
    ) {
      serialized += `\\${codePoint === 0 ? "fffd" : codePoint.toString(16)} `;
    } else {
      serialized += character;
    }
  }
  return `${serialized}"`;
}

function isCSSIdentifier(value: string): boolean {
  return /^-?(?:[_a-z]|[^\0-\x7f])(?:[_a-z0-9-]|[^\0-\x7f])*$/iu.test(value);
}

export function isValidCSSPageSelector(value: string): boolean {
  return serializeCSSPageSelector(value) !== null;
}

export function serializeCSSPageSelector(value: string): string | null {
  const selectors = value.split(",").map((selector) => selector.trim());
  if (
    selectors.some(
      (selector) =>
        selector === "" ||
        !/^(?:[-_a-z][-_a-z0-9]*)?(?::(?:left|right|first|blank))*$/iu.test(
          selector,
        ),
    )
  ) {
    return null;
  }
  return selectors
    .map((selector) =>
      selector.replace(/:(?:left|right|first|blank)/giu, (pseudoPage) =>
        pseudoPage.toLowerCase(),
      ),
    )
    .join(", ");
}

function hasBalancedBlock(source: string): boolean {
  const opening = source.indexOf("{");
  if (opening < 1 || !source.endsWith("}")) {
    return false;
  }
  let depth = 0;
  for (let index = opening; index < source.length; index += 1) {
    if (source[index] === "{") {
      depth += 1;
    } else if (source[index] === "}") {
      depth -= 1;
      if ((depth === 0 && index !== source.length - 1) || depth < 0) {
        return false;
      }
    }
  }
  return depth === 0;
}
