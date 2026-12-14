import { DOMException } from "@palim/core";
import { windowHistory } from "@palim/window";

import type { EngineResult, EngineValue } from "./adapter.js";
import { normal, thrown } from "./adapter.js";
import type { WindowRealmBindingContext } from "./window-realm-binding-context.js";
import type { StoredValue } from "./window-structured-value.js";
import { deserialize, serialize } from "./window-structured-value.js";

class HistoryState {
  constructor(readonly value: StoredValue) {}
}

export function installHistory(binding: WindowRealmBindingContext): void {
  const { context, engine, realm } = binding;
  const history = windowHistory(binding.window);
  const prototype = engine.createObject(realm, engine.objectPrototype(realm));
  const object = engine.createObject(realm, prototype);
  const stateCache = new WeakMap<HistoryState, EngineValue>();
  const constructor = context.function("History", 0, () =>
    context.typeError("Illegal constructor"),
  );
  context.installInterface(
    "History",
    constructor,
    prototype,
    binding.globalObject,
  );
  binding.attribute("history", () => object, false);

  function operate(
    run: () => EngineResult<EngineValue>,
  ): EngineResult<EngineValue> {
    try {
      return run();
    } catch (error) {
      if (error instanceof DOMException) {
        return thrown(
          binding.dom.createDOMException(error.message, error.name),
        );
      }
      throw error;
    }
  }
  function readState(): EngineValue {
    const state = history.state;
    if (!(state instanceof HistoryState)) {
      return engine.fromPrimitive(null);
    }
    const cached = stateCache.get(state);
    if (cached !== undefined) {
      return cached;
    }
    const value = deserialize(binding, state.value, new Map());
    stateCache.set(state, value);
    return value;
  }
  for (const property of ["length", "state"] as const) {
    context.attribute(prototype, property, (receiver) =>
      receiver !== object
        ? context.typeError("Invalid History receiver")
        : operate(() =>
            normal(
              property === "length"
                ? engine.fromPrimitive(history.length)
                : readState(),
            ),
          ),
    );
  }
  context.method(prototype, "pushState", 2, (receiver, args) => {
    const [data, unused] = args;
    if (receiver !== object || data === undefined || unused === undefined) {
      return context.typeError("Invalid History.pushState invocation");
    }
    const title = engine.toString(realm, unused);
    if (title.type === "throw") {
      return title;
    }
    const input = args[2];
    const url =
      input === undefined || engine.isNull(input) || engine.isUndefined(input)
        ? normal(null)
        : engine.toString(realm, input);
    if (url.type === "throw") {
      return url;
    }
    return operate(() => {
      history.assertActive();
      const state = serialize(binding, data, new Map());
      if (state.type === "throw") {
        return state;
      }
      history.pushState(new HistoryState(state.value), url.value);
      return context.undefined();
    });
  });
}
