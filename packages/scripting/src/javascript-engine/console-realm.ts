import type { WindowConsoleHandler, WindowConsoleMethod } from "@palim/window";
import { WindowConsole } from "@palim/window";

import type { EngineValue } from "./adapter.js";
import type { RealmBindingContext } from "./realm-binding-context.js";

const CONSOLE_METHODS: readonly WindowConsoleMethod[] = [
  "assert",
  "clear",
  "count",
  "countReset",
  "debug",
  "dir",
  "dirxml",
  "error",
  "group",
  "groupCollapsed",
  "groupEnd",
  "info",
  "log",
  "table",
  "time",
  "timeEnd",
  "timeLog",
  "trace",
  "warn",
];

export interface ConsoleRealmOptions {
  readonly currentTime?: () => number;
  readonly handler?: WindowConsoleHandler;
}

export function installConsoleRealm(
  context: RealmBindingContext,
  options: ConsoleRealmOptions = {},
): void {
  const namespacePrototype = context.engine.createObject(
    context.realm,
    context.engine.objectPrototype(context.realm),
  );
  const consoleObject = context.engine.createObject(
    context.realm,
    namespacePrototype,
  );
  const implementation = new WindowConsole(options);

  for (const method of CONSOLE_METHODS) {
    context.interfaceMethod(
      consoleObject,
      method,
      0,
      (_thisValue, argumentsList) => {
        const assertionPassed =
          method === "assert" && argumentsList[0] !== undefined
            ? context.engine.toBoolean(argumentsList[0])
            : undefined;
        const values =
          method === "assert" ? argumentsList.slice(1) : argumentsList;
        implementation.invoke({
          method,
          arguments: values.map((value) => consoleText(context, value)),
          ...(assertionPassed === undefined ? {} : { assertionPassed }),
          ...(method === "assert" && argumentsList[1] !== undefined
            ? {
                firstArgumentIsString:
                  context.engine.asString(argumentsList[1]) !== null,
              }
            : {}),
        });
        return context.undefined();
      },
    );
  }
  context.interfaceProperty("console", consoleObject);
}

function consoleText(context: RealmBindingContext, value: EngineValue): string {
  const result = context.string(value);
  return result.type === "normal" ? result.value : "<unprintable>";
}
