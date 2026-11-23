import type {
  DedicatedWorkerExtension,
  RealmObject,
  RealmResult,
  RealmValue,
  ServiceWorkerExtension,
  SharedWorkerExtension,
  WindowExtension,
  WindowExtensionContext,
} from "./index.js";
import {
  createWindowExtension,
  hostService,
  realmNormal,
  realmThrow,
} from "./index.js";
import type { HostPerformanceClock } from "./performance-clock.js";
import { hostPerformanceClockService } from "./performance-clock.js";

export function performancePolyfill(
  clock: HostPerformanceClock,
): WindowExtension &
  DedicatedWorkerExtension &
  SharedWorkerExtension &
  ServiceWorkerExtension {
  return createWindowExtension(
    (context) => {
      installPerformance(
        context,
        context.host.require(hostPerformanceClockService),
      );
    },
    [hostService(hostPerformanceClockService, clock)],
  ) as WindowExtension &
    DedicatedWorkerExtension &
    SharedWorkerExtension &
    ServiceWorkerExtension;
}

function installPerformance(
  context: WindowExtensionContext,
  clock: HostPerformanceClock,
): void {
  const states = new WeakSet<RealmObject>();
  const Interface = context.realm.defineInterface(
    "Performance",
    0,
    () => realmThrow(context.realm.createTypeError("Illegal constructor")),
    "EventTarget",
  );
  Interface.attribute("timeOrigin", (thisValue) =>
    withPerformance(context, states, thisValue, () => clock.timeOrigin),
  );
  Interface.method("now", 0, (thisValue) =>
    withPerformance(context, states, thisValue, () => clock.now()),
  );
  Interface.method("toJSON", 0, (thisValue) => {
    const object = context.realm.object(thisValue);
    if (object === null || !states.has(object)) {
      return realmThrow(
        context.realm.createTypeError("Invalid Performance receiver"),
      );
    }
    return context.realm.parseJSON(
      JSON.stringify({ timeOrigin: clock.timeOrigin }),
    );
  });
  const performance = Interface.create();
  context.realm.initializeEventTarget(performance);
  states.add(performance);
  context.realm.defineGlobalProperty("performance", performance);
}

function withPerformance(
  context: WindowExtensionContext,
  states: WeakSet<RealmObject>,
  thisValue: RealmValue,
  read: () => number,
): RealmResult<RealmValue> {
  const object = context.realm.object(thisValue);
  return object === null || !states.has(object)
    ? realmThrow(context.realm.createTypeError("Invalid Performance receiver"))
    : realmNormal(context.realm.primitive(read()));
}
