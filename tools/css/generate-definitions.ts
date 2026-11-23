import { readFile, writeFile } from "node:fs/promises";

interface Feature {
  readonly name: string;
  readonly syntax?: string;
  readonly initial?: string;
}

interface Property extends Feature {
  readonly inherited?: string;
  readonly legacyAliasOf?: string;
  readonly longhands?: readonly string[];
  readonly resetLonghands?: readonly string[];
}

interface AtRule extends Feature {
  readonly descriptors?: readonly Feature[];
}

interface WebrefCSS {
  readonly properties: readonly Property[];
  readonly atrules: readonly AtRule[];
  readonly functions: readonly Feature[];
  readonly types: readonly Feature[];
}

const [input, output] = process.argv.slice(2);
if (input === undefined || output === undefined) {
  throw new Error("Usage: generate-definitions.ts <css.json> <output.json>");
}

const source = JSON.parse(await readFile(input, "utf8")) as WebrefCSS;
const propertyNames = new Set(source.properties.map(({ name }) => name));

const properties = source.properties.map((property) => {
  if (property.legacyAliasOf !== undefined) {
    if (!propertyNames.has(property.legacyAliasOf)) {
      throw new Error(
        `Unknown alias target ${property.legacyAliasOf} for ${property.name}`,
      );
    }
    return {
      kind: "alias",
      name: property.name,
      target: property.legacyAliasOf,
    };
  }
  if (property.syntax === undefined) {
    return null;
  }
  if (property.longhands !== undefined || property.name === "all") {
    const longhands = property.longhands ?? [];
    const resetLonghands = property.resetLonghands ?? [];
    for (const name of [...longhands, ...resetLonghands]) {
      if (!propertyNames.has(name)) {
        throw new Error(`Unknown longhand ${name} for ${property.name}`);
      }
    }
    return {
      kind: "shorthand",
      name: property.name,
      longhands,
      resetLonghands,
      syntax: property.syntax,
    };
  }
  if (
    property.initial === undefined ||
    /^see individual properties$/iu.test(property.initial)
  ) {
    return null;
  }
  return {
    kind: "longhand",
    name: property.name,
    inherited: property.inherited?.toLowerCase() === "yes",
    initialText: property.initial,
    syntax: property.syntax,
  };
});

const generated = {
  longhands: Object.fromEntries(
    properties.flatMap((property) => {
      if (property?.kind !== "longhand") {
        return [];
      }
      const { name, ...definition } = property;
      return [[name, definition]];
    }),
  ),
  shorthands: Object.fromEntries(
    properties.flatMap((property) => {
      if (property?.kind !== "shorthand") {
        return [];
      }
      const { name, ...definition } = property;
      return [[name, definition]];
    }),
  ),
  aliases: Object.fromEntries(
    properties.flatMap((property) => {
      if (property?.kind !== "alias") {
        return [];
      }
      const { name, ...definition } = property;
      return [[name, definition]];
    }),
  ),
  atRules: source.atrules.map((rule) => ({
    name: rule.name,
    syntax: rule.syntax ?? null,
    descriptors: (rule.descriptors ?? []).map((descriptor) => {
      if (descriptor.syntax === undefined) {
        throw new Error(
          `Missing syntax for descriptor ${rule.name}/${descriptor.name}`,
        );
      }
      return {
        name: descriptor.name,
        syntax: descriptor.syntax,
        initialText: descriptor.initial ?? null,
      };
    }),
  })),
  functions: source.functions.map(({ name, syntax }) => ({
    name: stripFunction(name),
    syntax: syntax ?? null,
  })),
  types: source.types.map(({ name, syntax }) => ({
    name: stripType(name),
    syntax: syntax ?? null,
  })),
};

await writeFile(output, `${JSON.stringify(generated)}\n`);

function stripType(name: string): string {
  return name.replace(/^<|>$/gu, "");
}

function stripFunction(name: string): string {
  return name.replace(/\(\)$/u, "");
}
