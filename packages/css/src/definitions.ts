import generated from "./generated-definitions.json" with { type: "json" };
import type { CSSGrammar, CSSValue } from "./syntax.js";
import { compileCSSGrammar } from "./syntax.js";

export interface CSSLonghandDefinition {
  readonly kind: "longhand";
  readonly name: string;
  readonly inherited: boolean;
  readonly initial: CSSValue;
  readonly initialText: string;
  readonly grammar: CSSGrammar;
}

export interface CSSShorthandDefinition {
  readonly kind: "shorthand";
  readonly name: string;
  readonly longhands: readonly string[];
  readonly resetLonghands: readonly string[];
  readonly grammar: CSSGrammar;
}

export interface CSSAliasDefinition {
  readonly kind: "alias";
  readonly name: string;
  readonly target: string;
}

export type CSSPropertyDefinition =
  CSSLonghandDefinition | CSSShorthandDefinition | CSSAliasDefinition;

export interface CSSDescriptorDefinition {
  readonly name: string;
  readonly grammar: CSSGrammar;
  readonly initial: CSSValue | null;
}

export interface CSSAtRuleDefinition {
  readonly name: string;
  readonly grammar: CSSGrammar | null;
  readonly descriptors: readonly CSSDescriptorDefinition[];
}

export interface CSSNamedGrammarDefinition {
  readonly name: string;
  readonly grammar: CSSGrammar | null;
}

interface GeneratedFeature {
  readonly name: string;
  readonly syntax: string | null;
}

type GeneratedProperty =
  | CSSAliasDefinition
  | {
      readonly kind: "longhand";
      readonly name: string;
      readonly inherited: boolean;
      readonly initialText: string;
      readonly syntax: string;
    }
  | {
      readonly kind: "shorthand";
      readonly name: string;
      readonly longhands: readonly string[];
      readonly resetLonghands: readonly string[];
      readonly syntax: string;
    };

interface GeneratedDefinitions {
  readonly longhands: Readonly<
    Record<
      string,
      Omit<Extract<GeneratedProperty, { kind: "longhand" }>, "name">
    >
  >;
  readonly shorthands: Readonly<
    Record<
      string,
      Omit<Extract<GeneratedProperty, { kind: "shorthand" }>, "name">
    >
  >;
  readonly aliases: Readonly<Record<string, Omit<CSSAliasDefinition, "name">>>;
  readonly atRules: readonly {
    readonly name: string;
    readonly syntax: string | null;
    readonly descriptors: readonly (GeneratedFeature & {
      readonly initialText: string | null;
    })[];
  }[];
  readonly functions: readonly GeneratedFeature[];
  readonly types: readonly GeneratedFeature[];
}

const source = generated as unknown as GeneratedDefinitions;
export type CSSLonghandProperty = keyof typeof generated.longhands;
export type CSSShorthandProperty = keyof typeof generated.shorthands;
export type StandardCSSProperty =
  CSSLonghandProperty | CSSShorthandProperty | keyof typeof generated.aliases;
const generatedProperties: GeneratedProperty[] = [
  ...Object.entries(source.longhands).map(([name, definition]) => ({
    ...definition,
    name,
  })),
  ...Object.entries(source.shorthands).map(([name, definition]) => ({
    ...definition,
    name,
  })),
  ...Object.entries(source.aliases).map(([name, definition]) => ({
    ...definition,
    name,
  })),
];
const compiledProperties: CSSPropertyDefinition[] = generatedProperties.map(
  (property) => {
    if (property.kind === "alias") {
      return property;
    }
    const grammar = compileCSSGrammar(property.syntax);
    return property.kind === "shorthand"
      ? {
          kind: "shorthand",
          name: property.name,
          longhands: property.longhands,
          resetLonghands: property.resetLonghands,
          grammar,
        }
      : {
          kind: "longhand",
          name: property.name,
          inherited: property.inherited,
          initial: parseInitialValue(property.initialText),
          initialText: property.initialText,
          grammar,
        };
  },
);
const compiledTypes = source.types.map(compileFeature);
const compiledFunctions = source.functions.map(compileFeature);
const compiledAtRules: CSSAtRuleDefinition[] = source.atRules.map((rule) => ({
  name: rule.name,
  grammar: compileSyntax(rule.syntax),
  descriptors: rule.descriptors.map(compileDescriptor),
}));
const properties = new Map(
  compiledProperties.map((value) => [value.name, value]),
);
const types = new Map(
  compiledTypes.map((value) => [value.name, value.grammar]),
);
const functions = new Map(
  compiledFunctions.map((value) => [value.name, value.grammar]),
);

function compileFeature(feature: GeneratedFeature): CSSNamedGrammarDefinition {
  return { name: feature.name, grammar: compileSyntax(feature.syntax) };
}

function compileDescriptor(
  descriptor: GeneratedFeature & { readonly initialText: string | null },
): CSSDescriptorDefinition {
  if (descriptor.syntax === null) {
    throw new Error(`Missing syntax for CSS descriptor ${descriptor.name}`);
  }
  return {
    name: descriptor.name,
    grammar: compileCSSGrammar(descriptor.syntax),
    initial:
      descriptor.initialText === null
        ? null
        : parseInitialValue(descriptor.initialText),
  };
}

function compileSyntax(syntax: string | null): CSSGrammar | null {
  return syntax === null ? null : compileCSSGrammar(syntax);
}

function parseInitialValue(source: string): CSSValue {
  const value = source.trim();
  if (/^-?\d+$/u.test(value)) {
    return { kind: "integer", value: Number(value) };
  }
  if (/^-?(?:\d+|\d*\.\d+)%$/u.test(value)) {
    return { kind: "percentage", value: Number(value.slice(0, -1)) };
  }
  const dimension = /^(-?(?:\d+|\d*\.\d+))([a-z]+)$/iu.exec(value);
  if (dimension?.[1] !== undefined && dimension[2] !== undefined) {
    return {
      kind: "dimension",
      value: Number(dimension[1]),
      unit: dimension[2].toLowerCase(),
    };
  }
  if (/^['"].*['"]$/u.test(value)) {
    return { kind: "string", value: value.slice(1, -1) };
  }
  if (/^[a-z-]+$/iu.test(value)) {
    return { kind: "keyword", value: value.toLowerCase() };
  }
  const name = /^([a-z-]+)\(/iu.exec(value)?.[1];
  if (name !== undefined) {
    return { kind: "function", name, value };
  }
  if (!/\s/u.test(value)) {
    return { kind: "custom-ident", value };
  }
  return {
    kind: "list",
    values: value.split(/\s+/u).map(parseInitialValue),
  };
}

const all = properties.get("all");
if (all?.kind === "shorthand") {
  properties.set("all", {
    ...all,
    longhands: compiledProperties
      .filter(
        (definition): definition is CSSLonghandDefinition =>
          definition.kind === "longhand",
      )
      .map((definition) => definition.name)
      .filter((name) => name !== "direction" && name !== "unicode-bidi"),
  });
}

export function definitionForProperty(
  name: string,
): CSSLonghandDefinition | CSSShorthandDefinition | null {
  let definition = properties.get(name.toLowerCase());
  const seen = new Set<string>();
  while (definition?.kind === "alias") {
    if (seen.has(definition.name)) {
      throw new Error(`Cyclic CSS property alias ${definition.name}`);
    }
    seen.add(definition.name);
    definition = properties.get(definition.target);
  }
  return definition?.kind === "longhand" || definition?.kind === "shorthand"
    ? definition
    : null;
}

export function allPropertyDefinitions(): readonly CSSPropertyDefinition[] {
  return [...properties.values()];
}

export function allAtRuleDefinitions(): readonly CSSAtRuleDefinition[] {
  return compiledAtRules;
}

export function allTypeDefinitions(): readonly CSSNamedGrammarDefinition[] {
  return compiledTypes;
}

export function allFunctionDefinitions(): readonly CSSNamedGrammarDefinition[] {
  return compiledFunctions;
}

export function typeGrammar(name: string): CSSGrammar | null {
  return types.get(name) ?? null;
}

export function propertyGrammar(name: string): CSSGrammar | null {
  return definitionForProperty(name)?.grammar ?? null;
}

export function functionGrammar(name: string): CSSGrammar | null {
  return functions.get(name) ?? null;
}

export function grammarKeywords(name: string): ReadonlySet<string> {
  const keywords = new Set<string>();
  const grammar = typeGrammar(name);
  if (grammar !== null) {
    collectKeywords(grammar, keywords, new Set([name]));
  }
  return keywords;
}

function collectKeywords(
  grammar: CSSGrammar,
  keywords: Set<string>,
  seen: Set<string>,
): void {
  if (grammar.kind === "keyword") {
    keywords.add(grammar.value.toLowerCase());
    return;
  }
  if (grammar.kind === "type" && !seen.has(grammar.name)) {
    const resolved = typeGrammar(grammar.name);
    if (resolved !== null) {
      const nextSeen = new Set(seen);
      nextSeen.add(grammar.name);
      collectKeywords(resolved, keywords, nextSeen);
    }
    return;
  }
  if ("items" in grammar) {
    grammar.items.forEach((item) => {
      collectKeywords(item, keywords, seen);
    });
  } else if ("item" in grammar) {
    collectKeywords(grammar.item, keywords, seen);
  } else if (grammar.kind === "function") {
    collectKeywords(grammar.arguments, keywords, seen);
  }
}

const supported = new Set(
  compiledProperties
    .filter(
      (definition) =>
        definition.kind === "longhand" || definition.kind === "shorthand",
    )
    .filter((definition) => grammarSupported(definition.grammar, new Set()))
    .map((definition) => definition.name),
);

export function supportedPropertyNames(): readonly string[] {
  return [...supported];
}

function grammarSupported(grammar: CSSGrammar, seen: Set<string>): boolean {
  if (grammar.kind === "type") {
    if (builtinType(grammar.name)) {
      return true;
    }
    if (seen.has(grammar.name)) {
      return true;
    }
    const resolved = typeGrammar(grammar.name);
    if (resolved === null) {
      return false;
    }
    const nextSeen = new Set(seen);
    nextSeen.add(grammar.name);
    return grammarSupported(resolved, nextSeen);
  }
  if (grammar.kind === "property") {
    return propertyGrammar(grammar.name) !== null;
  }
  if (grammar.kind === "choice") {
    return grammar.items.some((item) => grammarSupported(item, seen));
  }
  if ("items" in grammar) {
    return grammar.items.every((item) => grammarSupported(item, seen));
  }
  if ("item" in grammar) {
    return grammarSupported(grammar.item, seen);
  }
  if (grammar.kind === "function") {
    return grammarSupported(grammar.arguments, seen);
  }
  return true;
}

function builtinType(name: string): boolean {
  return [
    "number",
    "integer",
    "length",
    "percentage",
    "length-percentage",
    "color",
    "url",
    "string",
    "custom-ident",
    "dashed-ident",
    "ident",
    "angle",
    "time",
    "resolution",
    "frequency",
    "flex",
  ].includes(name);
}

export const CSS_NAMED_COLOR_KEYWORDS = grammarKeywords("named-color");
export const CSS_SYSTEM_COLOR_KEYWORDS = grammarKeywords("system-color");
export const GENERIC_FONT_FAMILY_KEYWORDS = new Set([
  ...grammarKeywords("generic-font-complete"),
  ...grammarKeywords("generic-font-incomplete"),
  ...grammarKeywords("generic-font-script-specific"),
]);
export const STANDARD_CSS_PROPERTIES = supportedPropertyNames();
export const CSS_SHORTHAND_PROPERTY_NAMES = Object.keys(
  source.shorthands,
) as CSSShorthandProperty[];
export const CSS_SHORTHAND_PROPERTIES = new Set(CSS_SHORTHAND_PROPERTY_NAMES);
export const CSS_LONGHAND_PROPERTIES = Object.keys(
  source.longhands,
) as CSSLonghandProperty[];
