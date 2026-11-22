import type { CSSToken } from "./syntax.js";
import { tokenizeCSS } from "./syntax.js";

export type CSSNumericType = "length" | "number";

export interface CSSNumericValue {
  readonly type: CSSNumericType;
  readonly value: number | null;
}

export type CSSNumericToken = Extract<
  CSSToken,
  { readonly type: "dimension" | "number" | "percentage" }
>;

export type CSSNumericResolver = (
  token: CSSNumericToken,
) => CSSNumericValue | null;

export function isValidCSSMathLength(tokens: readonly CSSToken[]): boolean {
  return parseCSSMath(tokens, validationResolver)?.type === "length";
}

export function resolveCSSMathLength(
  value: string,
  resolver: CSSNumericResolver,
): number | null {
  const parsed = parseCSSMath(tokenizeCSS(value), resolver);
  return parsed?.type === "length" ? parsed.value : null;
}

function validationResolver(token: CSSNumericToken): CSSNumericValue {
  if (token.type === "number") {
    return { type: "number", value: token.value };
  }
  return { type: "length", value: token.value };
}

function parseCSSMath(
  source: readonly CSSToken[],
  resolver: CSSNumericResolver,
): CSSNumericValue | null {
  const tokens = source.filter((token) => token.type !== "whitespace");
  const parser = new CSSMathParser(tokens, resolver);
  const value = parser.parseSum();
  return value !== null && parser.done() ? value : null;
}

class CSSMathParser {
  #position = 0;

  constructor(
    private readonly tokens: readonly CSSToken[],
    private readonly resolver: CSSNumericResolver,
  ) {}

  done(): boolean {
    return this.#position === this.tokens.length;
  }

  parseSum(): CSSNumericValue | null {
    let result = this.#parseProduct();
    while (result !== null) {
      const operator = this.#delim();
      if (operator !== "+" && operator !== "-") {
        break;
      }
      this.#position += 1;
      const right = this.#parseProduct();
      if (right?.type !== result.type) {
        return null;
      }
      result = {
        type: result.type,
        value: combine(result.value, right.value, (left, next) =>
          operator === "+" ? left + next : left - next,
        ),
      };
    }
    return result;
  }

  #parseProduct(): CSSNumericValue | null {
    let result = this.#parsePrimary();
    while (result !== null) {
      const operator = this.#delim();
      if (operator !== "*" && operator !== "/") {
        break;
      }
      this.#position += 1;
      const right = this.#parsePrimary();
      if (right === null) {
        return null;
      }
      if (operator === "/") {
        if (right.type !== "number" || right.value === 0) {
          return null;
        }
        result = {
          type: result.type,
          value: combine(
            result.value,
            right.value,
            (left, next) => left / next,
          ),
        };
      } else if (result.type === "number") {
        result = {
          type: right.type,
          value: combine(
            result.value,
            right.value,
            (left, next) => left * next,
          ),
        };
      } else if (right.type === "number") {
        result = {
          type: result.type,
          value: combine(
            result.value,
            right.value,
            (left, next) => left * next,
          ),
        };
      } else {
        return null;
      }
    }
    return result;
  }

  #parsePrimary(): CSSNumericValue | null {
    const token = this.tokens[this.#position];
    if (
      token?.type === "dimension" ||
      token?.type === "percentage" ||
      token?.type === "number"
    ) {
      this.#position += 1;
      return this.resolver(token);
    }
    if (token?.type === "open-paren") {
      this.#position += 1;
      const value = this.parseSum();
      return value !== null && this.#consume("close-paren") ? value : null;
    }
    if (token?.type !== "function") {
      return null;
    }
    this.#position += 1;
    const name = token.value.toLowerCase();
    if (name === "calc") {
      const value = this.parseSum();
      return value !== null && this.#consume("close-paren") ? value : null;
    }
    if (name !== "min" && name !== "max" && name !== "clamp") {
      return null;
    }
    const values: CSSNumericValue[] = [];
    do {
      const value = this.parseSum();
      if (value === null) {
        return null;
      }
      values.push(value);
    } while (this.#consume("comma"));
    if (!this.#consume("close-paren")) {
      return null;
    }
    if (values.length === 0 || (name === "clamp" && values.length !== 3)) {
      return null;
    }
    const type = values[0]?.type;
    if (type === undefined || values.some((value) => value.type !== type)) {
      return null;
    }
    const numbers = values.map((value) => value.value);
    if (numbers.some((value) => value === null)) {
      return { type, value: null };
    }
    const resolved = numbers as number[];
    return {
      type,
      value:
        name === "min"
          ? Math.min(...resolved)
          : name === "max"
            ? Math.max(...resolved)
            : Math.max(
                resolved[0] ?? 0,
                Math.min(resolved[1] ?? 0, resolved[2] ?? 0),
              ),
    };
  }

  #consume(type: CSSToken["type"]): boolean {
    if (this.tokens[this.#position]?.type !== type) {
      return false;
    }
    this.#position += 1;
    return true;
  }

  #delim(): string | null {
    const token = this.tokens[this.#position];
    return token?.type === "delim" ? token.value : null;
  }
}

function combine(
  left: number | null,
  right: number | null,
  operation: (left: number, right: number) => number,
): number | null {
  return left === null || right === null ? null : operation(left, right);
}
