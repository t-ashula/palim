import { describe, expect, it } from "vitest";

import type { WindowConsoleCall } from "../src/console.js";
import { WindowConsole } from "../src/console.js";

describe("WindowConsole", () => {
  it("reports assertions and maintains count, group, and timer state", () => {
    const calls: WindowConsoleCall[] = [];
    let time = 10;
    const implementation = new WindowConsole({
      currentTime: () => time,
      handler: (call) => calls.push(call),
    });

    implementation.invoke({
      method: "assert",
      arguments: ["ignored"],
      assertionPassed: true,
      firstArgumentIsString: true,
    });
    implementation.invoke({
      method: "assert",
      arguments: ["failed"],
      assertionPassed: false,
      firstArgumentIsString: true,
    });
    implementation.invoke({ method: "count", arguments: ["item"] });
    implementation.invoke({ method: "group", arguments: ["group"] });
    implementation.invoke({ method: "groupEnd", arguments: [] });
    implementation.invoke({ method: "time", arguments: ["timer"] });
    time = 15;
    implementation.invoke({ method: "timeEnd", arguments: ["timer"] });

    expect(calls).toEqual([
      { method: "assert", arguments: ["Assertion failed: failed"] },
      { method: "count", arguments: ["item: 1"] },
      { method: "group", arguments: ["group"] },
      { method: "groupEnd", arguments: [] },
      { method: "timeEnd", arguments: ["timer: 5ms"] },
    ]);
  });

  it("does not share state between instances", () => {
    const calls: WindowConsoleCall[][] = [[], []];

    for (const instanceCalls of calls) {
      const implementation = new WindowConsole({
        handler: (call) => instanceCalls.push(call),
      });
      implementation.invoke({ method: "count", arguments: ["item"] });
    }

    expect(calls).toEqual([
      [{ method: "count", arguments: ["item: 1"] }],
      [{ method: "count", arguments: ["item: 1"] }],
    ]);
  });
});
