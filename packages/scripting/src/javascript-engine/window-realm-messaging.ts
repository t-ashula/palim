import type { Event } from "@palim/core";
import { dispatchTrustedEvent, DOMException } from "@palim/core";
import type { Window } from "@palim/window";
import { prepareWindowMessage } from "@palim/window";

import type {
  EngineCallable,
  EngineRealm,
  EngineResult,
  EngineValue,
} from "./adapter.js";
import { normal, thrown } from "./adapter.js";
import type { WindowRealmBindingContext } from "./window-realm-binding-context.js";
import { deserialize, serialize } from "./window-structured-value.js";

const windows = new WeakMap<EngineRealm, Window>();
const bindings = new WeakMap<Window, WindowRealmBindingContext>();

interface PostMessageOptions {
  readonly targetOrigin: string;
  readonly transfer: readonly EngineValue[];
}

function convertOptions(
  binding: WindowRealmBindingContext,
  args: readonly EngineValue[],
): EngineResult<PostMessageOptions> {
  const { context, engine, realm } = binding;
  const second = args[1];
  const options = second === undefined ? null : engine.asObject(second);
  let transfer = args[2];
  let targetOrigin = "/";
  if (
    args.length >= 3 ||
    (second !== undefined &&
      options === null &&
      !engine.isNull(second) &&
      !engine.isUndefined(second))
  ) {
    const origin = context.requiredString(args, 1, "postMessage", true);
    if (origin.type === "throw") {
      return origin;
    }
    targetOrigin = origin.value;
  } else if (options !== null) {
    const member = engine.get(realm, options, "targetOrigin");
    if (member.type === "throw") {
      return member;
    }
    const origin = context.optionalString(member.value, "/", true);
    if (origin.type === "throw") {
      return origin;
    }
    targetOrigin = origin.value;
    const list = engine.get(realm, options, "transfer");
    if (list.type === "throw") {
      return list;
    }
    transfer = list.value;
  }
  if (transfer === undefined || engine.isUndefined(transfer)) {
    return normal({ targetOrigin, transfer: [] });
  }
  const object = engine.asObject(transfer);
  if (object === null) {
    return context.typeError("transfer must be a sequence");
  }
  const items = context.iterableValues(object);
  if (items.type === "throw") {
    return items;
  }
  if (
    items.value === null ||
    items.value.some((item) => engine.asObject(item) === null)
  ) {
    return context.typeError("transfer must be a sequence of objects");
  }
  return normal({ targetOrigin, transfer: items.value });
}

export function installWindowMessaging(
  binding: WindowRealmBindingContext,
): void {
  const { context, engine, realm, window, dom } = binding;
  const { runtime } = context;
  windows.set(realm, window);
  bindings.set(window, binding);
  for (const type of ["message", "messageerror"] as const) {
    let handler: EngineCallable | null = null;
    const listener = (event: Event) => {
      if (handler === null || bindings.get(window) !== binding) {
        return;
      }
      const result = context.call(handler, binding.globalThis, [
        dom.platformObject(event),
      ]);
      if (result.type === "throw") {
        binding.reportException(result.value);
      }
    };
    context.attribute(
      binding.globalObject,
      `on${type}`,
      (receiver) =>
        binding.receiver(receiver) === null
          ? context.invalidReceiver("Window", `on${type}`)
          : normal(handler ?? engine.fromPrimitive(null)),
      (receiver, args) => {
        if (binding.receiver(receiver) === null) {
          return context.invalidReceiver("Window", `on${type}`);
        }
        const next = args[0] === undefined ? null : engine.asCallable(args[0]);
        if (next === null) {
          window.removeEventListener(type, listener);
        } else if (handler === null) {
          window.addEventListener(type, listener);
        }
        handler = next;
        return context.undefined();
      },
    );
  }
  binding.operation("postMessage", 1, (receiver, args) => {
    const target =
      engine.isUndefined(receiver) || engine.isNull(receiver)
        ? window
        : binding.receiver(receiver);
    if (target === null) {
      return context.invalidReceiver("Window", "postMessage");
    }
    const message = args[0];
    if (message === undefined) {
      return context.typeError("postMessage requires 1 argument");
    }
    const options = convertOptions(binding, args);
    if (options.type === "throw") {
      return options;
    }
    const source =
      windows.get(runtime.incumbentSettings?.realm ?? realm) ?? window;
    const recipient = bindings.get(target);
    let enqueue;
    try {
      enqueue = prepareWindowMessage(
        source,
        target,
        options.value.targetOrigin,
      );
    } catch (error) {
      if (error instanceof DOMException) {
        return thrown(dom.createDOMException(error.message, error.name));
      }
      throw error;
    }
    if (options.value.transfer.length !== 0) {
      return thrown(
        dom.createDOMException(
          "Unsupported transferable object",
          "DataCloneError",
        ),
      );
    }
    const data = serialize(binding, message, new Map());
    if (data.type === "throw") {
      return data;
    }
    if (recipient !== undefined) {
      enqueue((event) => {
        const deliver = () => {
          recipient.dom.setMessageEventData(
            event,
            deserialize(recipient, data.value, new Map()),
          );
          dispatchTrustedEvent(target, event);
        };
        const settings = runtime.settingsForRealm(recipient.realm);
        if (settings === null) {
          deliver();
        } else {
          runtime.run(settings, settings, deliver);
        }
      });
    }
    return context.undefined();
  });
}
