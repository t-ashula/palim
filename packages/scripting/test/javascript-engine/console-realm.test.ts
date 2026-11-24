import { Engine262Adapter } from "@palim/engine262";
import type { WindowConsoleCall } from "@palim/window";
import { describe, expect, it } from "vitest";

import type {
  EngineRealm,
  EngineValue,
  JavaScriptEngineAdapter,
} from "../../src/javascript-engine/adapter.js";
import { installConsoleRealm } from "../../src/javascript-engine/console-realm.js";
import { RealmBindingContext } from "../../src/javascript-engine/realm-binding-context.js";

function evaluate(
  engine: JavaScriptEngineAdapter,
  realm: EngineRealm,
  source: string,
): EngineValue {
  const result = engine.evaluate(realm, source);
  if (result.type === "throw") {
    throw new Error(engine.exceptionMessage(realm, result.value));
  }
  return result.value;
}

describe("console realm", () => {
  it("installs a namespace object and reports logging calls", () => {
    const engine = new Engine262Adapter();
    const realm = engine.createRealm();
    const calls: WindowConsoleCall[] = [];
    installConsoleRealm(new RealmBindingContext(engine, realm), {
      handler: (call) => calls.push(call),
    });

    evaluate(
      engine,
      realm,
      `
        if (
          typeof console !== "object" ||
          Object.getPrototypeOf(console) === Object.prototype ||
          Object.getPrototypeOf(Object.getPrototypeOf(console)) !== Object.prototype
        ) {
          throw new Error("console namespace prototype is invalid");
        }
        console.log("value", 7);
        console.assert(true, "ignored");
        console.assert(false, "failed");
      `,
    );

    expect(calls).toEqual([
      { method: "log", arguments: ["value", "7"] },
      { method: "assert", arguments: ["Assertion failed: failed"] },
    ]);
  });
});
