export type WindowConsoleMethod =
  | "assert"
  | "clear"
  | "count"
  | "countReset"
  | "debug"
  | "dir"
  | "dirxml"
  | "error"
  | "group"
  | "groupCollapsed"
  | "groupEnd"
  | "info"
  | "log"
  | "table"
  | "time"
  | "timeEnd"
  | "timeLog"
  | "trace"
  | "warn";

export interface WindowConsoleCall {
  readonly method: WindowConsoleMethod;
  readonly arguments: readonly string[];
}

export type WindowConsoleHandler = (call: WindowConsoleCall) => void;

export interface WindowConsoleInvocation extends WindowConsoleCall {
  readonly assertionPassed?: boolean;
  readonly firstArgumentIsString?: boolean;
}

export interface WindowConsoleOptions {
  readonly currentTime?: () => number;
  readonly handler?: WindowConsoleHandler;
}

export class WindowConsole {
  readonly #counts = new Map<string, number>();
  readonly #groups: WindowConsoleCall[] = [];
  readonly #timers = new Map<string, number>();
  readonly #currentTime: () => number;
  readonly #handler: WindowConsoleHandler;

  constructor(options: WindowConsoleOptions = {}) {
    this.#currentTime = options.currentTime ?? Date.now;
    this.#handler = options.handler ?? (() => undefined);
  }

  invoke(invocation: WindowConsoleInvocation): void {
    const { method } = invocation;
    if (method === "assert") {
      this.#assert(invocation);
      return;
    }
    if (method === "clear") {
      this.#groups.length = 0;
      this.#report(method, []);
      return;
    }
    if (method === "count" || method === "countReset") {
      this.#count(method, invocation.arguments[0] ?? "default");
      return;
    }
    if (method === "group" || method === "groupCollapsed") {
      const call = { method, arguments: invocation.arguments };
      this.#groups.push(call);
      this.#handler(call);
      return;
    }
    if (method === "groupEnd") {
      this.#groups.pop();
      this.#report(method, []);
      return;
    }
    if (method === "time") {
      this.#timers.set(
        invocation.arguments[0] ?? "default",
        this.#currentTime(),
      );
      return;
    }
    if (method === "timeLog" || method === "timeEnd") {
      this.#time(method, invocation.arguments);
      return;
    }
    this.#handler(invocation);
  }

  #assert(invocation: WindowConsoleInvocation): void {
    if (invocation.assertionPassed === true) {
      return;
    }
    const data = invocation.arguments;
    this.#report(
      "assert",
      data.length === 0
        ? ["Assertion failed"]
        : invocation.firstArgumentIsString === true
          ? [`Assertion failed: ${data[0] ?? ""}`, ...data.slice(1)]
          : ["Assertion failed", ...data],
    );
  }

  #count(method: "count" | "countReset", label: string): void {
    if (method === "count") {
      const value = (this.#counts.get(label) ?? 0) + 1;
      this.#counts.set(label, value);
      this.#report(method, [`${label}: ${String(value)}`]);
    } else if (this.#counts.has(label)) {
      this.#counts.set(label, 0);
    } else {
      this.#report("warn", [
        `Count for ${JSON.stringify(label)} does not exist`,
      ]);
    }
  }

  #time(method: "timeLog" | "timeEnd", data: readonly string[]): void {
    const label = data[0] ?? "default";
    const start = this.#timers.get(label);
    if (start === undefined) {
      this.#report("warn", [`Timer ${JSON.stringify(label)} does not exist`]);
      return;
    }
    this.#report(method, [
      `${label}: ${String(this.#currentTime() - start)}ms`,
      ...data.slice(1),
    ]);
    if (method === "timeEnd") {
      this.#timers.delete(label);
    }
  }

  #report(method: WindowConsoleMethod, data: readonly string[]): void {
    this.#handler({ method, arguments: data });
  }
}
