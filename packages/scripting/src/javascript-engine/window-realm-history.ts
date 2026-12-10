import { DOMException } from "@palim/core";
import { windowHistory } from "@palim/window";

import type {
  EngineObject,
  EnginePrimitive,
  EngineResult,
  EngineValue,
} from "./adapter.js";
import { normal, thrown } from "./adapter.js";
import type { WindowRealmBindingContext } from "./window-realm-binding-context.js";

type StoredValue = EnginePrimitive | StoredObject;

interface StoredObject {
  readonly arrayLength: number | null;
  readonly properties: Map<string, StoredValue>;
}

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

function serialize(
  binding: WindowRealmBindingContext,
  value: EngineValue,
  seen: Map<EngineObject, StoredObject>,
): EngineResult<StoredValue> {
  const { engine, realm } = binding;
  const primitive = engine.primitiveValue(value);
  if (primitive !== null) {
    return normal(primitive.value);
  }
  const object = engine.asObject(value);
  if (
    object === null ||
    engine.asCallable(value) !== null ||
    binding.dom.interfaceObject(value) !== null
  ) {
    return thrown(
      binding.dom.createDOMException(
        "The history state cannot be cloned",
        "DataCloneError",
      ),
    );
  }
  const stored = seen.get(object);
  if (stored !== undefined) {
    return normal(stored);
  }
  const array = engine.isArray(realm, object);
  if (array.type === "throw") {
    return array;
  }
  let arrayLength: number | null = null;
  if (array.value) {
    const length = engine.get(realm, object, "length");
    if (length.type === "throw") {
      return length;
    }
    const size = engine.toNumber(realm, length.value);
    if (size.type === "throw") {
      return size;
    }
    arrayLength = size.value;
  } else {
    const prototype = engine.getPrototypeOf(realm, object);
    if (prototype.type === "throw") {
      return prototype;
    }
    if (
      prototype.value !== null &&
      prototype.value !== engine.objectPrototype(realm)
    ) {
      return thrown(
        binding.dom.createDOMException(
          "The history state cannot be cloned",
          "DataCloneError",
        ),
      );
    }
  }
  const result: StoredObject = { arrayLength, properties: new Map() };
  seen.set(object, result);
  const keys = engine.ownEnumerablePropertyNames(realm, object);
  if (keys.type === "throw") {
    return keys;
  }
  for (const key of keys.value) {
    const property = engine.get(realm, object, key);
    if (property.type === "throw") {
      return property;
    }
    const serialized = serialize(binding, property.value, seen);
    if (serialized.type === "throw") {
      return serialized;
    }
    result.properties.set(key, serialized.value);
  }
  return normal(result);
}

function deserialize(
  binding: WindowRealmBindingContext,
  value: StoredValue,
  seen: Map<StoredObject, EngineObject>,
): EngineValue {
  const { engine, realm } = binding;
  if (value === null || typeof value !== "object") {
    return engine.fromPrimitive(value);
  }
  const existing = seen.get(value);
  if (existing !== undefined) {
    return existing;
  }
  const object =
    value.arrayLength === null
      ? engine.createObject(realm, engine.objectPrototype(realm))
      : engine.createArray(realm, []);
  seen.set(value, object);
  for (const [name, property] of value.properties) {
    engine.initializeDataProperty(
      object,
      name,
      deserialize(binding, property, seen),
      {
        configurable: true,
        enumerable: true,
        writable: true,
      },
    );
  }
  if (value.arrayLength !== null) {
    engine.defineDataProperty(
      realm,
      object,
      "length",
      engine.fromPrimitive(value.arrayLength),
      {
        configurable: false,
        enumerable: false,
        writable: true,
      },
    );
  }
  return object;
}
