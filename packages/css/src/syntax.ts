export type CSSToken =
  | { readonly type: "whitespace"; readonly raw: string }
  | { readonly type: "ident"; readonly value: string; readonly raw: string }
  | { readonly type: "function"; readonly value: string; readonly raw: string }
  | {
      readonly type: "hash";
      readonly value: string;
      readonly id: boolean;
      readonly raw: string;
    }
  | { readonly type: "string"; readonly value: string; readonly raw: string }
  | { readonly type: "bad-string"; readonly raw: string }
  | { readonly type: "number"; readonly value: number; readonly raw: string }
  | {
      readonly type: "dimension";
      readonly value: number;
      readonly unit: string;
      readonly raw: string;
    }
  | {
      readonly type: "percentage";
      readonly value: number;
      readonly raw: string;
    }
  | {
      readonly type: "at-keyword";
      readonly value: string;
      readonly raw: string;
    }
  | { readonly type: "colon"; readonly raw: ":" }
  | { readonly type: "semicolon"; readonly raw: ";" }
  | { readonly type: "comma"; readonly raw: "," }
  | { readonly type: "open-square"; readonly raw: "[" }
  | { readonly type: "close-square"; readonly raw: "]" }
  | { readonly type: "open-paren"; readonly raw: "(" }
  | { readonly type: "close-paren"; readonly raw: ")" }
  | { readonly type: "open-curly"; readonly raw: "{" }
  | { readonly type: "close-curly"; readonly raw: "}" }
  | { readonly type: "delim"; readonly value: string; readonly raw: string };

const REPLACEMENT_CHARACTER = "\uFFFD";

export function tokenizeCSS(input: string): readonly CSSToken[] {
  return new CSSTokenizer(preprocess(input)).tokenize();
}

function preprocess(input: string): string {
  const normalized = input.replace(/\r\n?|\f/g, "\n");
  let result = "";
  for (const character of normalized) {
    const codePoint = character.codePointAt(0) ?? 0;
    result +=
      codePoint === 0 || (codePoint >= 0xd800 && codePoint <= 0xdfff)
        ? REPLACEMENT_CHARACTER
        : character;
  }
  return result;
}

class CSSTokenizer {
  readonly #input: string;
  #position = 0;

  constructor(input: string) {
    this.#input = input;
  }

  tokenize(): readonly CSSToken[] {
    const tokens: CSSToken[] = [];
    while (!this.#done()) {
      const token = this.#consumeToken();
      if (token !== null) {
        tokens.push(token);
      }
    }
    return tokens;
  }

  #consumeToken(): CSSToken | null {
    const start = this.#position;
    const character = this.#peek();

    if (isWhitespace(character)) {
      this.#consumeWhile(isWhitespace);
      return { type: "whitespace", raw: this.#slice(start) };
    }

    if (character === "/" && this.#peek(1) === "*") {
      this.#position += 2;
      while (!this.#done()) {
        if (this.#peek() === "*" && this.#peek(1) === "/") {
          this.#position += 2;
          return null;
        }
        this.#position += 1;
      }
      return null;
    }

    if (character === '"' || character === "'") {
      return this.#consumeString(character, start);
    }

    if (character === "#") {
      this.#position += 1;
      if (isName(this.#peek()) || this.#validEscape()) {
        const id = this.#wouldStartIdent();
        return {
          type: "hash",
          value: this.#consumeName(),
          id,
          raw: this.#slice(start),
        };
      }
      return { type: "delim", value: "#", raw: "#" };
    }

    if (character === "@") {
      this.#position += 1;
      if (this.#wouldStartIdent()) {
        return {
          type: "at-keyword",
          value: this.#consumeName(),
          raw: this.#slice(start),
        };
      }
      return { type: "delim", value: "@", raw: "@" };
    }

    if (this.#wouldStartNumber()) {
      return this.#consumeNumeric(start);
    }

    if (this.#wouldStartIdent()) {
      const value = this.#consumeName();
      if (this.#peek() === "(") {
        this.#position += 1;
        return { type: "function", value, raw: this.#slice(start) };
      }
      return { type: "ident", value, raw: this.#slice(start) };
    }

    this.#position += 1;
    switch (character) {
      case ":":
        return { type: "colon", raw: ":" };
      case ";":
        return { type: "semicolon", raw: ";" };
      case ",":
        return { type: "comma", raw: "," };
      case "[":
        return { type: "open-square", raw: "[" };
      case "]":
        return { type: "close-square", raw: "]" };
      case "(":
        return { type: "open-paren", raw: "(" };
      case ")":
        return { type: "close-paren", raw: ")" };
      case "{":
        return { type: "open-curly", raw: "{" };
      case "}":
        return { type: "close-curly", raw: "}" };
      default:
        return { type: "delim", value: character, raw: character };
    }
  }

  #consumeString(ending: string, start: number): CSSToken {
    this.#position += 1;
    let value = "";
    while (!this.#done()) {
      const character = this.#peek();
      if (character === ending) {
        this.#position += 1;
        return { type: "string", value, raw: this.#slice(start) };
      }
      if (character === "\n") {
        return { type: "bad-string", raw: this.#slice(start) };
      }
      if (character === "\\") {
        if (this.#peek(1) === "\n") {
          this.#position += 2;
          continue;
        }
        if (this.#peek(1) === "") {
          this.#position += 1;
          continue;
        }
        value += this.#consumeEscape();
        continue;
      }
      value += character;
      this.#position += 1;
    }
    return { type: "string", value, raw: this.#slice(start) };
  }

  #consumeNumeric(start: number): CSSToken {
    const representation = this.#consumeNumber();
    const value = Number(representation);
    if (this.#wouldStartIdent()) {
      const unit = this.#consumeName();
      return {
        type: "dimension",
        value,
        unit,
        raw: this.#slice(start),
      };
    }
    if (this.#peek() === "%") {
      this.#position += 1;
      return { type: "percentage", value, raw: this.#slice(start) };
    }
    return { type: "number", value, raw: this.#slice(start) };
  }

  #consumeNumber(): string {
    const start = this.#position;
    if (this.#peek() === "+" || this.#peek() === "-") {
      this.#position += 1;
    }
    this.#consumeWhile(isDigit);
    if (this.#peek() === "." && isDigit(this.#peek(1))) {
      this.#position += 1;
      this.#consumeWhile(isDigit);
    }
    if (
      (this.#peek() === "e" || this.#peek() === "E") &&
      (isDigit(this.#peek(1)) ||
        ((this.#peek(1) === "+" || this.#peek(1) === "-") &&
          isDigit(this.#peek(2))))
    ) {
      this.#position += 1;
      if (this.#peek() === "+" || this.#peek() === "-") {
        this.#position += 1;
      }
      this.#consumeWhile(isDigit);
    }
    return this.#input.slice(start, this.#position);
  }

  #consumeName(): string {
    let result = "";
    while (!this.#done()) {
      const character = this.#peek();
      if (isName(character)) {
        result += character;
        this.#position += 1;
      } else if (character === "\\" && this.#validEscape()) {
        result += this.#consumeEscape();
      } else {
        break;
      }
    }
    return result;
  }

  #consumeEscape(): string {
    this.#position += 1;
    const character = this.#peek();
    if (isHexDigit(character)) {
      const start = this.#position;
      let count = 0;
      while (count < 6 && isHexDigit(this.#peek())) {
        this.#position += 1;
        count += 1;
      }
      const value = Number.parseInt(
        this.#input.slice(start, this.#position),
        16,
      );
      if (isWhitespace(this.#peek())) {
        this.#position += 1;
      }
      return value === 0 || value > 0x10ffff || isSurrogate(value)
        ? REPLACEMENT_CHARACTER
        : String.fromCodePoint(value);
    }
    if (character === "") {
      return REPLACEMENT_CHARACTER;
    }
    this.#position += 1;
    return character;
  }

  #wouldStartIdent(offset = 0): boolean {
    const first = this.#peek(offset);
    const second = this.#peek(offset + 1);
    if (first === "-") {
      return (
        isNameStart(second) || second === "-" || this.#validEscape(offset + 1)
      );
    }
    return isNameStart(first) || this.#validEscape(offset);
  }

  #wouldStartNumber(): boolean {
    const first = this.#peek();
    const second = this.#peek(1);
    const third = this.#peek(2);
    if (first === "+" || first === "-") {
      return isDigit(second) || (second === "." && isDigit(third));
    }
    return isDigit(first) || (first === "." && isDigit(second));
  }

  #validEscape(offset = 0): boolean {
    return this.#peek(offset) === "\\" && this.#peek(offset + 1) !== "\n";
  }

  #consumeWhile(predicate: (character: string) => boolean): void {
    while (predicate(this.#peek())) {
      this.#position += 1;
    }
  }

  #peek(offset = 0): string {
    return this.#input[this.#position + offset] ?? "";
  }

  #slice(start: number): string {
    return this.#input.slice(start, this.#position);
  }

  #done(): boolean {
    return this.#position >= this.#input.length;
  }
}

function isWhitespace(character: string): boolean {
  return character === "\n" || character === "\t" || character === " ";
}

function isDigit(character: string): boolean {
  return character >= "0" && character <= "9";
}

function isHexDigit(character: string): boolean {
  return (
    isDigit(character) ||
    (character >= "a" && character <= "f") ||
    (character >= "A" && character <= "F")
  );
}

function isNameStart(character: string): boolean {
  const codePoint = character.codePointAt(0) ?? 0;
  return (
    character === "_" ||
    (character >= "a" && character <= "z") ||
    (character >= "A" && character <= "Z") ||
    codePoint >= 0x80
  );
}

function isName(character: string): boolean {
  return isNameStart(character) || isDigit(character) || character === "-";
}

function isSurrogate(codePoint: number): boolean {
  return codePoint >= 0xd800 && codePoint <= 0xdfff;
}

export interface CSSRange {
  readonly min: number | null;
  readonly max: number | null;
}

export type CSSGrammar =
  | { readonly kind: "keyword"; readonly value: string }
  | { readonly kind: "literal"; readonly value: string }
  | { readonly kind: "type"; readonly name: string; readonly range?: CSSRange }
  | { readonly kind: "property"; readonly name: string }
  | {
      readonly kind: "function";
      readonly name: string;
      readonly arguments: CSSGrammar;
      readonly reference: boolean;
    }
  | { readonly kind: "sequence"; readonly items: readonly CSSGrammar[] }
  | { readonly kind: "choice"; readonly items: readonly CSSGrammar[] }
  | { readonly kind: "all"; readonly items: readonly CSSGrammar[] }
  | { readonly kind: "any"; readonly items: readonly CSSGrammar[] }
  | {
      readonly kind: "repeat";
      readonly item: CSSGrammar;
      readonly min: number;
      readonly max: number | null;
    }
  | {
      readonly kind: "comma-list";
      readonly item: CSSGrammar;
      readonly min: number;
      readonly max: number | null;
    }
  | { readonly kind: "optional"; readonly item: CSSGrammar };

export type CSSValue =
  | { readonly kind: "keyword"; readonly value: string }
  | { readonly kind: "number"; readonly value: number }
  | { readonly kind: "integer"; readonly value: number }
  | { readonly kind: "percentage"; readonly value: number }
  | {
      readonly kind: "dimension";
      readonly value: number;
      readonly unit: string;
    }
  | { readonly kind: "string"; readonly value: string }
  | { readonly kind: "url"; readonly value: string }
  | { readonly kind: "custom-ident"; readonly value: string }
  | { readonly kind: "color"; readonly value: string }
  | { readonly kind: "function"; readonly name: string; readonly value: string }
  | { readonly kind: "list"; readonly values: readonly CSSValue[] }
  | {
      readonly kind: "unresolved";
      readonly name: "var" | "env";
      readonly value: string;
    };

interface GrammarToken {
  readonly type: "atom" | "reference" | "property" | "symbol";
  readonly value: string;
}

export function compileCSSGrammar(source: string): CSSGrammar {
  const parser = new GrammarParser(tokenizeGrammar(source), source);
  const grammar = parser.parseChoice();
  parser.finish();
  return grammar;
}

class GrammarParser {
  readonly #tokens: readonly GrammarToken[];
  readonly #source: string;
  #position = 0;

  constructor(tokens: readonly GrammarToken[], source: string) {
    this.#tokens = tokens;
    this.#source = source;
  }

  finish(): void {
    if (this.#peek() !== undefined) {
      throw this.#error("Unexpected token");
    }
  }

  parseChoice(): CSSGrammar {
    return this.#combinator("|", "choice", () => this.#parseAny());
  }

  #parseAny(): CSSGrammar {
    return this.#combinator("||", "any", () => this.#parseAll());
  }

  #parseAll(): CSSGrammar {
    return this.#combinator("&&", "all", () => this.#parseSequence());
  }

  #combinator(
    symbol: string,
    kind: "choice" | "any" | "all",
    parse: () => CSSGrammar,
  ): CSSGrammar {
    const items = [parse()];
    while (this.#peek()?.type === "symbol" && this.#peek()?.value === symbol) {
      this.#position += 1;
      items.push(parse());
    }
    const first = items[0];
    if (first === undefined) {
      throw this.#error("Expected term");
    }
    return items.length === 1 ? first : { kind, items };
  }

  #parseSequence(): CSSGrammar {
    const items: CSSGrammar[] = [];
    while (this.#startsTerm()) {
      items.push(this.#parseTerm());
    }
    if (items.length === 0) {
      throw this.#error("Expected term");
    }
    const first = items[0];
    if (first === undefined) {
      throw this.#error("Expected term");
    }
    return items.length === 1 ? first : { kind: "sequence", items };
  }

  #parseTerm(): CSSGrammar {
    const token = this.#consume();
    let grammar: CSSGrammar;
    if (token.type === "symbol" && token.value === "[") {
      grammar = this.parseChoice();
      this.#expect("]");
    } else if (token.type === "reference") {
      grammar = token.value.endsWith("()")
        ? {
            kind: "function",
            name: stripFunction(token.value),
            arguments: { kind: "literal", value: "" },
            reference: true,
          }
        : typeGrammar(token.value);
    } else if (token.type === "property") {
      grammar = { kind: "property", name: token.value };
    } else if (token.type === "atom" && token.value.endsWith("(")) {
      const name = token.value.slice(0, -1);
      const end = this.#matchingCloseParenthesis();
      const argumentTokens = this.#tokens.slice(this.#position, end);
      const parser = new GrammarParser(argumentTokens, this.#source);
      const args =
        argumentTokens.length === 0
          ? { kind: "literal" as const, value: "" }
          : parser.parseChoice();
      parser.finish();
      this.#position = end + 1;
      grammar = { kind: "function", name, arguments: args, reference: false };
    } else {
      grammar = /^-?[_a-z][-_a-z0-9]*$/iu.test(token.value)
        ? { kind: "keyword", value: token.value }
        : { kind: "literal", value: token.value };
    }

    for (;;) {
      const multiplier =
        this.#peek()?.type === "symbol" ? this.#peek()?.value : undefined;
      if (multiplier === "?") {
        this.#position += 1;
        grammar = { kind: "optional", item: grammar };
      } else if (multiplier === "*" || multiplier === "+") {
        this.#position += 1;
        grammar = {
          kind: "repeat",
          item: grammar,
          min: multiplier === "+" ? 1 : 0,
          max: null,
        };
      } else if (multiplier === "#") {
        this.#position += 1;
        grammar = { kind: "comma-list", item: grammar, min: 1, max: null };
      } else if (multiplier?.startsWith("{") === true) {
        this.#position += 1;
        const [minimum, maximum = minimum] = multiplier.slice(1, -1).split(",");
        grammar = {
          kind: "repeat",
          item: grammar,
          min: Number(minimum),
          max: maximum === "" ? null : Number(maximum),
        };
      } else if (multiplier === "!") {
        this.#position += 1;
      } else {
        break;
      }
    }
    return grammar;
  }

  #startsTerm(): boolean {
    const token = this.#peek();
    return (
      token !== undefined &&
      (token.type !== "symbol" || !["|", "||", "&&", "]"].includes(token.value))
    );
  }

  #matchingCloseParenthesis(): number {
    let depth = 1;
    for (let index = this.#position; index < this.#tokens.length; index += 1) {
      const value = this.#tokens[index]?.value;
      if (value?.endsWith("(") === true) {
        depth += 1;
      }
      if (value === ")") {
        depth -= 1;
      }
      if (depth === 0) {
        return index;
      }
    }
    throw this.#error("Unclosed function");
  }

  #peek(): GrammarToken | undefined {
    return this.#tokens[this.#position];
  }

  #consume(): GrammarToken {
    const token = this.#tokens[this.#position];
    if (token === undefined) {
      throw this.#error("Unexpected end");
    }
    this.#position += 1;
    return token;
  }

  #expect(value: string): void {
    if (this.#consume().value !== value) {
      throw this.#error(`Expected ${value}`);
    }
  }

  #error(message: string): SyntaxError {
    return new SyntaxError(
      `${message} at ${String(this.#position)} in ${JSON.stringify(this.#source)}`,
    );
  }
}

function tokenizeGrammar(source: string): readonly GrammarToken[] {
  const tokens: GrammarToken[] = [];
  let position = 0;
  while (position < source.length) {
    const character = source.charAt(position);
    if (/\s/u.test(character)) {
      position += 1;
      continue;
    }
    if (character === "'" || character === '"') {
      const end = source.indexOf(character, position + 1);
      if (end < 0) {
        throw new SyntaxError(`Unclosed quoted literal in ${source}`);
      }
      tokens.push({ type: "atom", value: source.slice(position + 1, end) });
      position = end + 1;
      continue;
    }
    if (character === "<") {
      const end = matchingAngle(source, position);
      const value = source.slice(position + 1, end);
      const property = /^'([^']+)'$/u.exec(value)?.[1];
      tokens.push({
        type: property === undefined ? "reference" : "property",
        value: property ?? value,
      });
      position = end + 1;
      continue;
    }
    const combinator = /^(\|\||&&|\|)/u.exec(source.slice(position))?.[1];
    if (combinator !== undefined) {
      tokens.push({ type: "symbol", value: combinator });
      position += combinator.length;
      continue;
    }
    if ("[]?*+#!".includes(character)) {
      tokens.push({ type: "symbol", value: character });
      position += 1;
      continue;
    }
    if (character === "{") {
      const end = source.indexOf("}", position);
      if (end < 0) {
        throw new SyntaxError(`Unclosed multiplier in ${source}`);
      }
      tokens.push({ type: "symbol", value: source.slice(position, end + 1) });
      position = end + 1;
      continue;
    }
    if (character === ")") {
      tokens.push({ type: "symbol", value: character });
      position += 1;
      continue;
    }
    const match = /^[^\s<>{}\[\]?*+#!|&)]+\(?/u.exec(source.slice(position));
    if (match?.[0] === undefined) {
      throw new SyntaxError(
        `Unexpected grammar token at ${String(position)} in ${source}`,
      );
    }
    tokens.push({ type: "atom", value: match[0] });
    position += match[0].length;
  }
  return tokens;
}

function matchingAngle(source: string, start: number): number {
  let depth = 1;
  for (let index = start + 1; index < source.length; index += 1) {
    if (source[index] === "<") {
      depth += 1;
    }
    if (source[index] === ">") {
      depth -= 1;
    }
    if (depth === 0) {
      return index;
    }
  }
  throw new SyntaxError(`Unclosed reference in ${source}`);
}

function typeGrammar(source: string): Extract<CSSGrammar, { kind: "type" }> {
  const match = /^([a-z][\w-]*)(?:\s*\[\s*([^,\]]+),\s*([^\]]+)\])?/iu.exec(
    source,
  );
  if (match?.[1] === undefined) {
    throw new SyntaxError(`Invalid type <${source}>`);
  }
  if (match[2] === undefined || match[3] === undefined) {
    return { kind: "type", name: match[1] };
  }
  return {
    kind: "type",
    name: match[1],
    range: { min: rangeBound(match[2]), max: rangeBound(match[3]) },
  };
}

function rangeBound(source: string): number | null {
  const value = source.trim().replace("−", "-");
  return value.includes("∞") ? null : Number(value);
}

function stripFunction(name: string): string {
  return name.replace(/\(\)$/u, "");
}

export interface CSSGrammarResolver {
  readonly type: (name: string) => CSSGrammar | null;
  readonly property: (name: string) => CSSGrammar | null;
  readonly function: (name: string) => CSSGrammar | null;
}

interface Match {
  readonly end: number;
  readonly values: readonly CSSValue[];
}

export function matchCSSGrammar(
  grammar: CSSGrammar,
  input: readonly CSSToken[],
  resolver: CSSGrammarResolver,
): readonly CSSValue[] | null {
  const tokens = input.filter((token) => token.type !== "whitespace");
  return (
    match(grammar, tokens, 0, resolver, new Set()).find(
      (result) => result.end === tokens.length,
    )?.values ?? null
  );
}

function match(
  grammar: CSSGrammar,
  tokens: readonly CSSToken[],
  start: number,
  resolver: CSSGrammarResolver,
  seen: Set<string>,
): readonly Match[] {
  if (grammar.kind === "keyword") {
    const token = tokens[start];
    return token?.type === "ident" &&
      token.value.toLowerCase() === grammar.value.toLowerCase()
      ? [{ end: start + 1, values: [{ kind: "keyword", value: token.value }] }]
      : [];
  }
  if (grammar.kind === "literal") {
    if (grammar.value === "") {
      return [{ end: start, values: [] }];
    }
    return tokens[start]?.raw === grammar.value
      ? [{ end: start + 1, values: [] }]
      : [];
  }
  if (grammar.kind === "type" || grammar.kind === "property") {
    const key = `${grammar.kind}:${grammar.name}`;
    const builtin =
      grammar.kind === "type" ? matchBuiltin(grammar, tokens[start]) : null;
    if (builtin !== null) {
      return [{ end: start + 1, values: [builtin] }];
    }
    if (grammar.kind === "type" && builtinType(grammar.name)) {
      return [];
    }
    if (seen.has(key)) {
      return [];
    }
    const resolved =
      grammar.kind === "type"
        ? resolver.type(grammar.name)
        : resolver.property(grammar.name);
    if (resolved === null) {
      return [];
    }
    const nextSeen = new Set(seen);
    nextSeen.add(key);
    return match(resolved, tokens, start, resolver, nextSeen);
  }
  if (grammar.kind === "function") {
    if (grammar.reference) {
      const resolved = resolver.function(grammar.name);
      if (resolved !== null) {
        return match(resolved, tokens, start, resolver, seen);
      }
    }
    const token = tokens[start];
    if (
      token?.type !== "function" ||
      token.value.toLowerCase() !== grammar.name.toLowerCase()
    ) {
      return [];
    }
    const end = functionEnd(tokens, start);
    if (end === null) {
      return [];
    }
    const source = tokens
      .slice(start, end + 1)
      .map((item) => item.raw)
      .join("");
    if (grammar.name === "var" || grammar.name === "env") {
      return [
        {
          end: end + 1,
          values: [{ kind: "unresolved", name: grammar.name, value: source }],
        },
      ];
    }
    const inner = tokens.slice(start + 1, end);
    const valid = match(grammar.arguments, inner, 0, resolver, seen).some(
      (result) => result.end === inner.length,
    );
    return valid
      ? [
          {
            end: end + 1,
            values: [{ kind: "function", name: grammar.name, value: source }],
          },
        ]
      : [];
  }
  if (grammar.kind === "choice") {
    return grammar.items.flatMap((item) =>
      match(item, tokens, start, resolver, new Set(seen)),
    );
  }
  if (grammar.kind === "sequence") {
    return matchSequence(grammar.items, tokens, start, resolver, seen);
  }
  if (grammar.kind === "all" || grammar.kind === "any") {
    return matchUnordered(
      grammar.items,
      grammar.kind === "all",
      tokens,
      start,
      resolver,
      seen,
    );
  }
  if (grammar.kind === "optional") {
    return [
      { end: start, values: [] },
      ...match(grammar.item, tokens, start, resolver, seen),
    ];
  }
  return matchRepeat(grammar, tokens, start, resolver, seen);
}

function matchSequence(
  items: readonly CSSGrammar[],
  tokens: readonly CSSToken[],
  start: number,
  resolver: CSSGrammarResolver,
  seen: Set<string>,
): readonly Match[] {
  let results: readonly Match[] = [{ end: start, values: [] }];
  for (const item of items) {
    results = results.flatMap((result) =>
      match(item, tokens, result.end, resolver, new Set(seen)).map((next) => ({
        end: next.end,
        values: [...result.values, ...next.values],
      })),
    );
  }
  return results;
}

function matchUnordered(
  items: readonly CSSGrammar[],
  requireAll: boolean,
  tokens: readonly CSSToken[],
  start: number,
  resolver: CSSGrammarResolver,
  seen: Set<string>,
): readonly Match[] {
  if (items.length === 0) {
    return [{ end: start, values: [] }];
  }
  const results: Match[] = requireAll ? [] : [{ end: start, values: [] }];
  items.forEach((item, index) => {
    const remaining = [...items.slice(0, index), ...items.slice(index + 1)];
    for (const head of match(item, tokens, start, resolver, new Set(seen))) {
      if (head.end === start) {
        continue;
      }
      if (remaining.length === 0) {
        results.push(head);
      }
      for (const tail of matchUnordered(
        remaining,
        requireAll,
        tokens,
        head.end,
        resolver,
        seen,
      )) {
        if (!requireAll || tail.end > head.end) {
          results.push({
            end: tail.end,
            values: [...head.values, ...tail.values],
          });
        }
      }
    }
  });
  return results;
}

function matchRepeat(
  grammar: Extract<CSSGrammar, { kind: "repeat" | "comma-list" }>,
  tokens: readonly CSSToken[],
  start: number,
  resolver: CSSGrammarResolver,
  seen: Set<string>,
): readonly Match[] {
  const results: Match[] = [];
  const visit = (
    position: number,
    count: number,
    values: readonly CSSValue[],
  ): void => {
    if (count >= grammar.min) {
      results.push({ end: position, values });
    }
    if (grammar.max !== null && count >= grammar.max) {
      return;
    }
    let itemStart = position;
    if (grammar.kind === "comma-list" && count > 0) {
      if (tokens[itemStart]?.type !== "comma") {
        return;
      }
      itemStart += 1;
    }
    for (const next of match(
      grammar.item,
      tokens,
      itemStart,
      resolver,
      new Set(seen),
    )) {
      if (next.end > itemStart) {
        visit(next.end, count + 1, [...values, ...next.values]);
      }
    }
  };
  visit(start, 0, []);
  return results;
}

function matchBuiltin(
  grammar: Extract<CSSGrammar, { kind: "type" }>,
  token: CSSToken | undefined,
): CSSValue | null {
  if (token === undefined) {
    return null;
  }
  const range = (value: number): boolean =>
    (grammar.range?.min == null || value >= grammar.range.min) &&
    (grammar.range?.max == null || value <= grammar.range.max);
  if (
    grammar.name === "number" &&
    token.type === "number" &&
    range(token.value)
  ) {
    return { kind: "number", value: token.value };
  }
  if (
    grammar.name === "integer" &&
    token.type === "number" &&
    Number.isInteger(token.value) &&
    range(token.value)
  ) {
    return { kind: "integer", value: token.value };
  }
  if (
    grammar.name === "percentage" &&
    token.type === "percentage" &&
    range(token.value)
  ) {
    return { kind: "percentage", value: token.value };
  }
  if (
    [
      "length",
      "length-percentage",
      "angle",
      "time",
      "resolution",
      "frequency",
      "flex",
    ].includes(grammar.name)
  ) {
    if (token.type === "dimension" && range(token.value)) {
      return { kind: "dimension", value: token.value, unit: token.unit };
    }
    if (
      grammar.name === "length-percentage" &&
      token.type === "percentage" &&
      range(token.value)
    ) {
      return { kind: "percentage", value: token.value };
    }
    if (
      (grammar.name === "length" || grammar.name === "length-percentage") &&
      token.type === "number" &&
      token.value === 0
    ) {
      return { kind: "number", value: 0 };
    }
  }
  if (grammar.name === "string" && token.type === "string") {
    return { kind: "string", value: token.value };
  }
  if (
    ["ident", "custom-ident", "dashed-ident"].includes(grammar.name) &&
    token.type === "ident"
  ) {
    return { kind: "custom-ident", value: token.value };
  }
  if (
    grammar.name === "color" &&
    ["ident", "hash", "function"].includes(token.type)
  ) {
    return { kind: "color", value: token.raw };
  }
  if (
    grammar.name === "url" &&
    token.type === "function" &&
    token.value.toLowerCase() === "url"
  ) {
    return { kind: "url", value: token.raw };
  }
  return null;
}

function builtinType(name: string): boolean {
  return [
    "number",
    "integer",
    "length",
    "percentage",
    "length-percentage",
    "string",
    "custom-ident",
    "dashed-ident",
    "ident",
    "color",
    "url",
    "angle",
    "time",
    "resolution",
    "frequency",
    "flex",
  ].includes(name);
}

function functionEnd(
  tokens: readonly CSSToken[],
  start: number,
): number | null {
  let depth = 1;
  for (let index = start + 1; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token?.type === "function" || token?.type === "open-paren") {
      depth += 1;
    }
    if (token?.type === "close-paren") {
      depth -= 1;
    }
    if (depth === 0) {
      return index;
    }
  }
  return null;
}
