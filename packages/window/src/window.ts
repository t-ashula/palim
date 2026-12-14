import type {
  Document,
  Element,
  FrameRequestCallback,
  Location,
  Origin,
  Window as WindowInstance,
  WindowErrorHandler,
  WindowErrorReport,
} from "@palim/core";
import {
  bindEventTarget,
  createReadonlyCSSStyleProperties,
  documentImplementation,
  DOMException,
  EventTarget,
  eventTargetImplementation,
  MessageEvent,
  originFromURL,
  parseHTML,
  selectionForDocument,
  URL,
} from "@palim/core";
import { documentLayout } from "@palim/layout";

import { serializeBlobURLOrigin } from "./blob-url.js";
import type { WindowConsoleCall, WindowConsoleHandler } from "./console.js";
import { resolvedStyle } from "./resolved-style.js";
import { TrustedTypePolicyFactory } from "./trusted-types.js";

export type {
  FrameRequestCallback,
  Location,
  WindowErrorHandler,
  WindowErrorReport,
} from "@palim/core";

export type Window = WindowInstance;

export interface WindowOptions {
  readonly consoleHandler?: WindowConsoleHandler;
  readonly url?: string | URL;
  readonly viewport?: WindowViewport;
}

export interface WindowViewport {
  readonly width: number;
  readonly height: number;
}

interface WindowInterface {
  readonly length: number;
  readonly name: string;
  readonly prototype: Window;
  [Symbol.hasInstance](value: unknown): value is Window;
}

class BrowsingContext {
  readonly historyEntries: { readonly url: URL; readonly state: unknown }[];

  constructor(
    readonly window: Window,
    readonly windowProxy: Window,
    activeDocument: Document,
    readonly creationURL: URL,
    readonly parent: BrowsingContext | null,
    readonly frameElement: Element | null,
  ) {
    this.activeDocument = activeDocument;
    this.historyEntries = [{ url: creationURL, state: null }];
  }

  activeDocument: Document;

  get top(): BrowsingContext {
    return this.parent?.top ?? this;
  }
}

export function windowHistory(window: Window): {
  readonly length: number;
  readonly state: unknown;
  assertActive(): void;
  pushState(state: unknown, url: string | null): void;
} {
  const context = windowEnvironment(window).browsingContext;
  function activeDocument(): Document {
    for (
      let current: BrowsingContext | null = context;
      current !== null;
      current = current.parent
    ) {
      if (current.activeDocument.defaultView !== current.windowProxy) {
        throw new DOMException(
          "The document is not fully active",
          "SecurityError",
        );
      }
    }
    return context.activeDocument;
  }
  return {
    assertActive() {
      activeDocument();
    },
    get length() {
      activeDocument();
      return context.historyEntries.length;
    },
    get state() {
      activeDocument();
      return context.historyEntries.at(-1)?.state ?? null;
    },
    pushState(state, url) {
      const document = activeDocument();
      const implementation = documentImplementation(document);
      const previous = implementation.url;
      const target =
        url === null || url === ""
          ? previous
          : URL.parse(url, document.baseURI);
      if (target === null || !canRewriteHistoryURL(previous, target)) {
        throw new DOMException(
          "Cannot rewrite the document URL",
          "SecurityError",
        );
      }
      const entry = { url: target, state };
      if (
        previous.href === "about:blank" &&
        context.historyEntries.length === 1
      ) {
        context.historyEntries[0] = entry;
      } else {
        context.historyEntries.push(entry);
      }
      implementation.url = target;
    },
  };
}

function canRewriteHistoryURL(current: URL, target: URL): boolean {
  if (
    current.protocol !== target.protocol ||
    current.username !== target.username ||
    current.password !== target.password ||
    current.host !== target.host
  ) {
    return false;
  }
  if (current.protocol === "http:" || current.protocol === "https:") {
    return true;
  }
  return (
    current.pathname === target.pathname &&
    (current.protocol === "file:" ||
      current.href.split("#", 1)[0] === target.href.split("#", 1)[0])
  );
}

interface WindowEnvironment {
  readonly browsingContext: BrowsingContext;
  readonly location: Location;
  readonly consoleHandler: WindowConsoleHandler | null;
  readonly errorHandlers: Set<WindowErrorHandler>;
  readonly errors: WindowErrorReport[];
  readonly timers: Map<number, unknown>;
  readonly trustedTypes: TrustedTypePolicyFactory;
  readonly viewport: WindowViewport;
  animationFrameScheduler: () => void;
  microtaskScheduler: WindowMicrotaskScheduler;
  nextTimerId: number;
}

export type WindowMicrotaskScheduler = (callback: () => void) => void;

const WINDOW_ENVIRONMENTS = new WeakMap<object, WindowEnvironment>();
const DOCUMENT_ANIMATION_FRAME_STATES = new WeakMap<
  Document,
  {
    readonly callbacks: Map<number, FrameRequestCallback>;
    nextIdentifier: number;
  }
>();

class WindowPlatform extends EventTarget implements Window {
  constructor(construction?: unknown) {
    super();
    if (!(construction instanceof WindowConstruction)) {
      throw new TypeError("Illegal constructor");
    }
    const proxy = new Proxy(this, {});
    bindEventTarget(proxy, eventTargetImplementation(this));

    const document = construction.document ?? parseHTML("");
    const url = new URL(construction.options.url ?? "about:blank");
    const implementation = documentImplementation(document);
    const parentContext =
      construction.parent === null
        ? null
        : windowEnvironment(construction.parent).browsingContext;
    implementation.url = url;
    if (parentContext === null) {
      implementation.origin = originFromURL(url);
    } else {
      implementation.origin = documentImplementation(
        parentContext.activeDocument,
      ).origin;
      implementation.aboutBaseURL = new URL(
        parentContext.activeDocument.baseURI,
      );
    }
    const environment = {
      browsingContext: new BrowsingContext(
        this,
        proxy,
        document,
        url,
        parentContext,
        construction.frameElement,
      ),
      location: new LocationPlatform(proxy),
      consoleHandler: construction.options.consoleHandler ?? null,
      errorHandlers: new Set<WindowErrorHandler>(),
      errors: [],
      timers: new Map<number, unknown>(),
      trustedTypes: new TrustedTypePolicyFactory(),
      viewport:
        construction.options.viewport ??
        (construction.frameElement === null
          ? { width: 1024, height: 768 }
          : frameViewport(construction.frameElement)),
      animationFrameScheduler: () => undefined,
      microtaskScheduler: (callback: () => void) => {
        hostMicrotasks().queueMicrotask(callback);
      },
      nextTimerId: 1,
    };
    WINDOW_ENVIRONMENTS.set(this, environment);
    WINDOW_ENVIRONMENTS.set(proxy, environment);
    implementation.defaultView = proxy;
    implementation.eventParentTarget = eventTargetImplementation(proxy);
    return proxy;
  }

  get window(): Window {
    return windowEnvironment(this).browsingContext.windowProxy;
  }

  get self(): Window {
    return windowEnvironment(this).browsingContext.windowProxy;
  }

  get frames(): Window {
    return windowEnvironment(this).browsingContext.windowProxy;
  }

  get document(): Document {
    return windowEnvironment(this).browsingContext.activeDocument;
  }

  get location(): Location {
    return windowEnvironment(this).location;
  }

  get top(): Window {
    return windowEnvironment(this).browsingContext.top.windowProxy;
  }

  get parent(): Window {
    const context = windowEnvironment(this).browsingContext;
    return (context.parent ?? context).windowProxy;
  }

  get frameElement(): Element | null {
    return windowEnvironment(this).browsingContext.frameElement;
  }

  get innerWidth(): number {
    return windowEnvironment(this).viewport.width;
  }

  get innerHeight(): number {
    return windowEnvironment(this).viewport.height;
  }

  getSelection() {
    return selectionForDocument(this.document);
  }

  getComputedStyle(element: Element, pseudoElement: string | null = null) {
    const document = element.ownerDocument;
    if (document === null) {
      throw new TypeError("Element has no owner document");
    }
    return createReadonlyCSSStyleProperties(() =>
      resolvedStyle(element, pseudoElement),
    );
  }

  requestAnimationFrame(callback: FrameRequestCallback): number {
    if (typeof callback !== "function") {
      throw new TypeError("Animation frame callback must be callable");
    }
    const environment = windowEnvironment(this);
    const state = animationFrameState(this.document);
    state.nextIdentifier = (state.nextIdentifier + 1) >>> 0;
    state.callbacks.set(state.nextIdentifier, callback);
    environment.animationFrameScheduler();
    return state.nextIdentifier;
  }

  cancelAnimationFrame(handle: number): void {
    animationFrameState(this.document).callbacks.delete(handle >>> 0);
  }

  onerror(handler: WindowErrorHandler): () => void {
    if (typeof handler !== "function") {
      throw new TypeError("Window error handler must be callable");
    }
    const environment = windowEnvironment(this);
    environment.errorHandlers.add(handler);
    flush(environment.errors, handler);
    return () => {
      environment.errorHandlers.delete(handler);
    };
  }
}

class LocationPlatform implements Location {
  readonly #window: Window;

  constructor(window: Window) {
    this.#window = window;
  }

  get href(): string {
    return this.url().href;
  }

  get origin(): string {
    return this.url().origin;
  }

  get pathname(): string {
    return this.url().pathname;
  }

  get search(): string {
    return this.url().search;
  }

  get hash(): string {
    return this.url().hash;
  }

  toString(): string {
    return this.href;
  }

  private url(): URL {
    return new URL(this.#window.document.URL);
  }
}

class WindowConstruction {
  constructor(
    readonly options: WindowOptions,
    readonly document?: Document,
    readonly parent: Window | null = null,
    readonly frameElement: Element | null = null,
  ) {}
}

Object.defineProperties(WindowPlatform, {
  length: { configurable: true, value: 0 },
  name: { configurable: true, value: "Window" },
});

export const Window = WindowPlatform as unknown as WindowInterface;

export function createWindow(options: WindowOptions = {}): Window {
  return new WindowPlatform(new WindowConstruction(options));
}

export function createWindowForDocument(
  document: Document,
  options: WindowOptions = {},
): Window {
  return new WindowPlatform(new WindowConstruction(options, document));
}

export function createChildWindow(
  parent: Window,
  frameElement: Element,
  options: WindowOptions = {},
): Window {
  return new WindowPlatform(
    new WindowConstruction(options, undefined, parent, frameElement),
  );
}

export function detachWindow(window: Window): void {
  const implementation = documentImplementation(window.document);
  implementation.defaultView = null;
  implementation.eventParentTarget = null;
}

export function replaceWindowDocument(
  window: Window,
  document: Document,
): void {
  const context = windowEnvironment(window).browsingContext;
  const previousImplementation = documentImplementation(context.activeDocument);
  previousImplementation.defaultView = null;
  previousImplementation.eventParentTarget = null;
  context.activeDocument = document;
  const implementation = documentImplementation(document);
  implementation.defaultView = context.windowProxy;
  implementation.eventParentTarget = eventTargetImplementation(
    context.windowProxy,
  );
}

export function windowViewport(window: Window): WindowViewport {
  return windowEnvironment(window).viewport;
}

function frameViewport(frame: Element): WindowViewport {
  const size = () => {
    const document = frame.ownerDocument;
    return document === null
      ? null
      : (documentLayout(document)?.usedValues(frame) ?? null);
  };
  return {
    get width() {
      return size()?.width ?? 0;
    },
    get height() {
      return size()?.height ?? 0;
    },
  };
}

export function windowTrustedTypes(window: Window): TrustedTypePolicyFactory {
  return windowEnvironment(window).trustedTypes;
}

export function reportWindowError(
  window: Window,
  report: WindowErrorReport,
): void {
  const environment = windowEnvironment(window);
  deliver(environment.errorHandlers, environment.errors, report);
}

export function reportWindowConsole(
  window: Window,
  call: WindowConsoleCall,
): void {
  const environment = windowEnvironment(window);
  environment.consoleHandler?.(call);
}

function sameOrigin(left: Origin, right: Origin): boolean {
  if (left.type === "opaque") {
    return left.isSameOrigin(right);
  }
  return (
    right.type === "tuple" &&
    left.scheme === right.scheme &&
    left.host === right.host &&
    left.port === right.port
  );
}

export function prepareWindowMessage(
  source: Window,
  target: Window,
  targetOrigin: string,
): (deliver: (event: MessageEvent) => void) => void {
  const document = target.document;
  const origin = documentImplementation(source.document).origin;
  let expected: Origin | null = null;
  if (targetOrigin === "/") {
    expected = origin;
  } else if (targetOrigin !== "*") {
    const url = URL.parse(targetOrigin);
    if (url === null) {
      throw new DOMException("Invalid target origin", "SyntaxError");
    }
    expected = originFromURL(url);
  }
  return (deliver) => {
    hostTimers().setTimeout(() => {
      if (
        document.defaultView !== target ||
        target.document !== document ||
        (expected !== null &&
          !sameOrigin(expected, documentImplementation(document).origin))
      ) {
        return;
      }
      deliver(
        new MessageEvent("message", {
          origin: serializeBlobURLOrigin(origin),
          source: source.window,
        }),
      );
    }, 0);
  };
}

export function scheduleWindowTimeout(
  window: Window,
  callback: () => void,
  delay: number,
): number {
  const environment = windowEnvironment(window);
  const id = environment.nextTimerId;
  environment.nextTimerId += 1;
  const handle = hostTimers().setTimeout(() => {
    environment.timers.delete(id);
    callback();
  }, delay);
  environment.timers.set(id, handle);
  return id;
}

export function clearWindowTimeout(window: Window, id: number): void {
  const environment = windowEnvironment(window);
  const handle = environment.timers.get(id);
  if (handle === undefined) {
    return;
  }
  hostTimers().clearTimeout(handle);
  environment.timers.delete(id);
}

export function runWindowAnimationFrameCallbacks(
  window: Window,
  timestamp: number,
): boolean {
  const state = animationFrameState(window.document);
  const identifiers = Array.from(state.callbacks.keys());
  for (const identifier of identifiers) {
    const callback = state.callbacks.get(identifier);
    if (callback === undefined) {
      continue;
    }
    state.callbacks.delete(identifier);
    callback(timestamp);
  }
  return state.callbacks.size > 0;
}

export function setWindowAnimationFrameScheduler(
  window: Window,
  scheduler: () => void,
): void {
  windowEnvironment(window).animationFrameScheduler = scheduler;
}

export function scheduleWindowMicrotask(
  window: Window,
  callback: () => void,
): void {
  windowEnvironment(window).microtaskScheduler(callback);
}

export function setWindowMicrotaskScheduler(
  window: Window,
  scheduler: WindowMicrotaskScheduler,
): void {
  windowEnvironment(window).microtaskScheduler = scheduler;
}

function windowEnvironment(window: Window): WindowEnvironment {
  const environment = WINDOW_ENVIRONMENTS.get(window);
  if (environment === undefined) {
    throw new TypeError("Invalid Window receiver");
  }
  return environment;
}

function animationFrameState(document: Document) {
  let state = DOCUMENT_ANIMATION_FRAME_STATES.get(document);
  if (state === undefined) {
    state = { callbacks: new Map(), nextIdentifier: 0 };
    DOCUMENT_ANIMATION_FRAME_STATES.set(document, state);
  }
  return state;
}

function deliver<T>(
  handlers: ReadonlySet<(value: T) => void>,
  pending: T[],
  value: T,
): void {
  if (handlers.size === 0) {
    pending.push(value);
    return;
  }
  for (const handler of handlers) {
    handler(value);
  }
}

function flush<T>(pending: T[], handler: (value: T) => void): void {
  const values = pending.splice(0);
  for (const value of values) {
    handler(value);
  }
}

function hostTimers(): {
  setTimeout(callback: () => void, delay: number): unknown;
  clearTimeout(handle: unknown): void;
} {
  const host: unknown = globalThis;
  return host as {
    setTimeout(callback: () => void, delay: number): unknown;
    clearTimeout(handle: unknown): void;
  };
}

function hostMicrotasks(): {
  queueMicrotask(callback: () => void): void;
} {
  const host: unknown = globalThis;
  return host as { queueMicrotask(callback: () => void): void };
}
