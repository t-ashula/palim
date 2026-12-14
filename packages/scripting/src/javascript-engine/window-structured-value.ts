import type {
  EngineObject,
  EnginePrimitive,
  EngineResult,
  EngineValue,
} from "./adapter.js";
import { normal, thrown } from "./adapter.js";
import type { WindowRealmBindingContext } from "./window-realm-binding-context.js";

export type StoredValue = EnginePrimitive | StoredObject;

interface StoredObject {
  readonly arrayLength: number | null;
  readonly properties: Map<string, StoredValue>;
}

export function serialize(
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
        "The value cannot be cloned",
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
      prototype.value !== engine.objectPrototype(realm) &&
      prototype.value !==
        engine.objectPrototype(
          binding.context.runtime.incumbentSettings?.realm ?? realm,
        )
    ) {
      return thrown(
        binding.dom.createDOMException(
          "The value cannot be cloned",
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

export function deserialize(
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
