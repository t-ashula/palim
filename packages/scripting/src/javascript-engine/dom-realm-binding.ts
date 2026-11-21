import type {
  Document,
  ErrorEvent,
  Event,
  EventTarget,
  MessageEvent,
  MutationObserverMicrotaskScheduler,
  PromiseRejectionEvent,
  SlotChangeMicrotaskScheduler,
} from "@palim/core";
import { setSlotChangeMicrotaskScheduler } from "@palim/core";

import type {
  EngineObject,
  EngineRealm,
  EngineResult,
  EngineValue,
  JavaScriptEngineAdapter,
} from "./adapter.js";
import { DOMRealmBindingContext } from "./dom-realm-binding-context.js";
import { installDOMRealmInterfaces } from "./dom-realm-installer.js";
import { RealmBindingContext } from "./realm-binding-context.js";
import type { TrustedTypesRealmAccess } from "./trusted-types-realm-interface-installer.js";

export type RealmExceptionReporter = (value: EngineValue) => void;
export type DOMRealmInterfaceInstaller = (
  context: DOMRealmBindingContext,
) => void;

export class DOMRealmBinding {
  readonly #context: DOMRealmBindingContext;
  readonly #associatedDocument: Document | null;

  constructor(
    engine: JavaScriptEngineAdapter,
    realm: EngineRealm,
    associatedDocument: Document | null = null,
    context = new RealmBindingContext(engine, realm),
    reportException: RealmExceptionReporter = () => undefined,
    installInterfaces: DOMRealmInterfaceInstaller = installDOMRealmInterfaces,
  ) {
    this.#associatedDocument = associatedDocument;
    this.#context = new DOMRealmBindingContext(
      context,
      associatedDocument,
      reportException,
    );
    installInterfaces(this.#context);
  }

  expose(name: string, interfaceObject: object): void {
    this.#context.expose(name, interfaceObject);
  }

  get eventTargetPrototype(): EngineObject {
    return this.#context.eventTargetPrototype;
  }

  get eventPrototype(): EngineObject {
    return this.#context.eventPrototype;
  }

  platformObject(interfaceObject: object): EngineObject {
    return this.#context.platformObject(interfaceObject);
  }

  createDOMException(message: string, name: string): EngineObject {
    return this.#context.createDOMException(message, name);
  }

  bindPlatformObject(
    interfaceObject: object,
    platformObject: EngineObject,
  ): void {
    this.#context.bindPlatformObject(interfaceObject, platformObject);
  }

  associatePlatformObject(
    interfaceObject: object,
    platformObject: EngineObject,
  ): void {
    this.#context.associatePlatformObject(interfaceObject, platformObject);
  }

  setMutationObserverMicrotaskScheduler(
    scheduler: MutationObserverMicrotaskScheduler,
  ): void {
    this.#context.mutationObserverMicrotaskScheduler = scheduler;
  }

  setSlotChangeMicrotaskScheduler(
    scheduler: SlotChangeMicrotaskScheduler,
  ): void {
    if (this.#associatedDocument !== null) {
      setSlotChangeMicrotaskScheduler(this.#associatedDocument, scheduler);
    }
  }

  interfaceObject(value: EngineValue): object | null {
    return this.#context.interfaceObject(value);
  }

  setTrustedTypesAccess(access: TrustedTypesRealmAccess): void {
    this.#context.trustedTypes = access;
  }

  parserOptionsPolicyInput(
    value: EngineValue | undefined,
  ): EngineResult<EngineObject> {
    return this.#context.parserOptionsPolicyInput(
      value,
      true,
      "createParserOptions",
    );
  }

  setErrorEventError(event: ErrorEvent, value: EngineValue): void {
    this.#context.errorEventErrors.set(event, value);
  }

  errorEventError(event: ErrorEvent): EngineValue | undefined {
    return this.#context.errorEventErrors.get(event);
  }

  setPromiseRejectionEventValues(
    event: PromiseRejectionEvent,
    promise: EngineObject,
    reason: EngineValue,
  ): void {
    this.#context.promiseRejectionEventPromises.set(event, promise);
    this.#context.promiseRejectionEventReasons.set(event, reason);
  }

  setMessageEventData(event: MessageEvent, data: EngineValue): void {
    this.#context.messageEventData.set(event, data);
  }

  setEventHandler(target: EventTarget, handler: (event: Event) => void): void {
    this.#context.setEventHandler(target, handler);
  }

  setEventHandlerAttribute(
    target: EventTarget,
    type: string,
    value: EngineValue,
  ): void {
    this.#context.setEventHandlerAttribute(target, type, value);
  }

  dispatchEvent(target: EventTarget, event: Event): boolean {
    return this.#context.dispatchEvent(target, event);
  }
}
