import type { EventTarget, Node } from "@palim/core";
import {
  documentImplementation,
  Element,
  Event,
  HTMLLinkElement,
  HTMLScriptElement,
  HTMLStyleElement,
  nodeImplementation,
  SVG_NAMESPACE,
  URL,
} from "@palim/core";
import type { HostServices, WindowExtension } from "@palim/polyfills";
import { createHostServices } from "@palim/polyfills";
import type {
  Resource,
  ResourceLoader,
  Window,
  WindowScripting,
} from "@palim/window";
import { loadResource } from "@palim/window";

import type {
  EngineResult,
  EngineValue,
  JavaScriptEngineAdapter,
} from "./javascript-engine/adapter.js";
import type {
  ClassicScript,
  WindowEnvironmentSettings,
  WindowScriptEventLoop,
} from "./javascript-engine/window-classic-script.js";
import { WindowScriptEnvironment } from "./javascript-engine/window-classic-script.js";
import { installWindowExtensions } from "./javascript-engine/window-extension-context.js";
import type { WindowRealmBinding } from "./javascript-engine/window-realm-binding.js";

export {
  ClassicScript,
  WindowEnvironmentSettings,
} from "./javascript-engine/window-classic-script.js";

export interface ParserInsertedScriptExecutionResult {
  readonly type: "execution";
  readonly element: Element;
  readonly url: string;
  readonly script: ClassicScript;
  readonly result: EngineResult<EngineValue>;
}

export interface ParserInsertedScriptLoadError {
  readonly type: "load-error";
  readonly element: HTMLScriptElement;
  readonly url: string;
  readonly error:
    | "decode-failure"
    | "invalid-resource"
    | "invalid-url"
    | "load-failure"
    | "missing-loader";
}

export type ParserInsertedScriptResult =
  ParserInsertedScriptExecutionResult | ParserInsertedScriptLoadError;

export interface WindowScriptingCapability {
  installWindow(
    binding: WindowRealmBinding,
    settings: WindowEnvironmentSettings,
    resourceLoader: ResourceLoader | null,
  ): void;
  waitForPendingTasks(): Promise<void>;
}

export function createWindowScripting(
  engine: JavaScriptEngineAdapter,
  window: Window,
  resourceLoader: ResourceLoader | null,
  extensions: readonly WindowExtension[] = [],
  hostServices: HostServices = createHostServices(),
  capabilities: readonly WindowScriptingCapability[] = [],
): WindowScriptingEnvironment {
  return new WindowScriptingEnvironment(
    engine,
    window,
    resourceLoader,
    extensions,
    hostServices,
    undefined,
    capabilities,
  );
}

export class WindowScriptingEnvironment
  extends WindowScriptEnvironment
  implements WindowScripting
{
  readonly scriptResults: ParserInsertedScriptResult[] = [];
  readonly #resourceLoader: ResourceLoader | null;
  readonly #extensions: readonly WindowExtension[];
  readonly #hostServices: HostServices;
  readonly #pendingResourceLoads: Promise<void>[] = [];
  readonly #capabilities: readonly WindowScriptingCapability[];

  constructor(
    engine: JavaScriptEngineAdapter,
    window: Window,
    resourceLoader: ResourceLoader | null,
    extensions: readonly WindowExtension[] = [],
    hostServices: HostServices = createHostServices(),
    eventLoop?: WindowScriptEventLoop,
    capabilities: readonly WindowScriptingCapability[] = [],
  ) {
    super(engine, window, eventLoop);
    this.#resourceLoader = resourceLoader;
    this.#extensions = extensions;
    this.#hostServices = hostServices;
    this.#capabilities = capabilities;
    for (const capability of this.#capabilities) {
      capability.installWindow(
        this.binding,
        this.settings,
        this.#resourceLoader,
      );
    }
    installWindowExtensions(
      this.#extensions,
      this.binding,
      this.settings,
      this.eventLoop,
      this.#hostServices,
    );
    documentImplementation(this.window.document).scriptingMode = "enabled";
    const implementation = documentImplementation(this.window.document);
    const previousChildrenChangedSteps = implementation.childrenChangedSteps;
    implementation.childrenChangedSteps = (node) => {
      previousChildrenChangedSteps?.(node);
      this.#processDynamicScript(node);
    };
    const previousPostConnectionSteps = implementation.postConnectionSteps;
    implementation.postConnectionSteps = (node) => {
      previousPostConnectionSteps?.(node);
      this.processElement(node);
      this.#processDynamicScript(node);
    };
  }

  processElement(node: unknown): void {
    if (
      !(node instanceof HTMLStyleElement) &&
      !(node instanceof HTMLLinkElement) &&
      !(node instanceof HTMLScriptElement)
    ) {
      return;
    }
    for (const eventType of ["error", "load"] as const) {
      const source = node.getAttribute(`on${eventType}`);
      if (source === null) {
        continue;
      }
      const callback = this.eventLoop.runScript(this.settings, () =>
        this.engine.evaluate(
          this.settings.realm,
          `(function (event) {\n${source}\n})`,
        ),
      );
      if (callback.type === "throw") {
        this.settings.reportException(callback.value);
        continue;
      }
      this.binding.dom.setEventHandlerAttribute(
        node,
        eventType,
        callback.value,
      );
    }
  }

  processJavaScriptURL(url: string): string | null {
    let source: string;
    try {
      source = decodeURIComponent(url.slice("javascript:".length));
    } catch {
      source = url.slice("javascript:".length);
    }
    const script = this.createClassicScript(source, url);
    const result = this.runClassicScript(script);
    if (result.type === "throw") {
      this.binding.reportException(result.value, url, script.mutedErrors);
      return null;
    }
    return this.engine.asString(result.value);
  }

  async waitForPendingScripts(): Promise<void> {
    await Promise.all(this.#pendingResourceLoads);
    await Promise.all(
      this.#capabilities.map((capability) => capability.waitForPendingTasks()),
    );
  }

  dispatchEvent(target: EventTarget, event: Event): boolean {
    return this.binding.dom.dispatchEvent(target, event);
  }

  createChild(
    window: Window,
    resourceLoader: ResourceLoader | null,
  ): WindowScriptingEnvironment {
    return new WindowScriptingEnvironment(
      this.engine,
      window,
      resourceLoader,
      this.#extensions,
      this.#hostServices,
      this.eventLoop,
      this.#capabilities,
    );
  }

  processScript(element: unknown): Promise<void> | void {
    if (
      !isScriptElement(element) ||
      nodeImplementation(element).scriptAlreadyStarted ||
      !isClassicScript(element)
    ) {
      return;
    }
    if (!(element instanceof HTMLScriptElement)) {
      if (element.textContent === "") {
        return;
      }
      nodeImplementation(element).scriptAlreadyStarted = true;
      this.#executeScript(
        element,
        element.textContent ?? "",
        this.#baseURL(element).href,
      );
      return;
    }
    this.processElement(element);
    const source = element.getAttribute("src");
    if (source === null) {
      if (element.text === "") {
        return;
      }
      nodeImplementation(element).scriptAlreadyStarted = true;
      this.#executeScript(element, element.text, this.#baseURL(element).href);
      return;
    }
    nodeImplementation(element).scriptAlreadyStarted = true;
    if (element.async || element.defer) {
      this.#pendingResourceLoads.push(
        this.#loadAndExecuteExternalScript(element, source),
      );
      return;
    }

    return this.#loadAndExecuteExternalScript(element, source);
  }

  #processDynamicScript(node: Node): void {
    if (
      !(node instanceof HTMLScriptElement) ||
      nodeImplementation(node).scriptAlreadyStarted ||
      !node.isConnected ||
      !isClassicScript(node)
    ) {
      return;
    }
    const source = node.getAttribute("src");
    if (source === null) {
      if (node.text === "") {
        return;
      }
      nodeImplementation(node).scriptAlreadyStarted = true;
      this.#executeScript(node, node.text, this.#baseURL(node).href);
      return;
    }
    nodeImplementation(node).scriptAlreadyStarted = true;
    const loading = this.#loadAndExecuteExternalScript(node, source);
    this.#pendingResourceLoads.push(loading);
  }

  async #loadAndExecuteExternalScript(
    element: HTMLScriptElement,
    source: string,
  ): Promise<void> {
    let resourceURL: URL;
    try {
      resourceURL = new URL(source, this.#baseURL(element));
    } catch {
      this.#recordLoadError(element, source, "invalid-url");
      return;
    }
    let resource: Resource;
    try {
      const loaded = loadResource(
        this.#resourceLoader,
        new URL(resourceURL.href),
      );
      if (loaded.type !== "resource") {
        this.#recordLoadError(
          element,
          resourceURL.href,
          loaded.type === "missing-loader" ? "missing-loader" : "load-failure",
        );
        return;
      }
      resource = await loaded.resource;
    } catch {
      this.#recordLoadError(element, resourceURL.href, "load-failure");
      return;
    }
    if (!(resource.body instanceof Uint8Array)) {
      this.#recordLoadError(element, resourceURL.href, "invalid-resource");
      return;
    }

    let finalURL: URL;
    try {
      finalURL =
        resource.url === undefined
          ? resourceURL
          : new URL(resource.url, resourceURL);
    } catch {
      this.#recordLoadError(element, resourceURL.href, "invalid-resource");
      return;
    }
    let sourceText: string;
    try {
      sourceText = decodeClassicScript(resource, element);
    } catch {
      this.#recordLoadError(element, resourceURL.href, "decode-failure");
      return;
    }
    this.#executeScript(element, sourceText, finalURL.href);
    this.dispatchEvent(element, new Event("load"));
  }

  #baseURL(element: Element): URL {
    const fallback = this.settings.apiBaseURL;
    const value = element.ownerDocument
      ?.querySelector("base[href]")
      ?.getAttribute("href");
    if (value === null || value === undefined) {
      return fallback;
    }
    try {
      return new URL(value, fallback);
    } catch {
      return fallback;
    }
  }

  #executeScript(
    element: Element,
    sourceText: string,
    sourceURL: string,
  ): void {
    const script = this.createClassicScript(sourceText, sourceURL);
    const implementation = documentImplementation(
      element.ownerDocument ?? this.window.document,
    );
    const previousCurrentScript = implementation.currentScript;
    implementation.currentScript = element;
    try {
      const result = this.runClassicScript(script);
      this.scriptResults.push({
        type: "execution",
        element,
        url: sourceURL,
        script,
        result,
      });
      if (result.type === "throw") {
        this.binding.reportException(
          result.value,
          sourceURL,
          script.mutedErrors,
        );
      }
    } finally {
      implementation.currentScript = previousCurrentScript;
    }
  }

  #recordLoadError(
    element: HTMLScriptElement,
    url: string,
    error: ParserInsertedScriptLoadError["error"],
  ): void {
    this.scriptResults.push({ type: "load-error", element, url, error });
    this.dispatchEvent(element, new Event("error"));
  }
}

const JAVASCRIPT_MIME_TYPE_ESSENCES = new Set([
  "application/ecmascript",
  "application/javascript",
  "application/x-ecmascript",
  "application/x-javascript",
  "text/ecmascript",
  "text/javascript",
  "text/javascript1.0",
  "text/javascript1.1",
  "text/javascript1.2",
  "text/javascript1.3",
  "text/javascript1.4",
  "text/javascript1.5",
  "text/jscript",
  "text/livescript",
  "text/x-ecmascript",
  "text/x-javascript",
]);

function isScriptElement(element: unknown): element is Element {
  return (
    element instanceof HTMLScriptElement ||
    (element instanceof Element &&
      element.namespaceURI === SVG_NAMESPACE &&
      element.localName === "script")
  );
}

function isClassicScript(element: Element): boolean {
  if (!element.isConnected) {
    return false;
  }
  if (!(element instanceof HTMLScriptElement)) {
    return true;
  }
  if (element.noModule) {
    return false;
  }
  const typeAttribute = element.getAttribute("type");
  if (typeAttribute !== null) {
    if (typeAttribute === "") {
      return true;
    }
    const type = asciiLowercase(stripASCIIWhitespace(typeAttribute));
    return JAVASCRIPT_MIME_TYPE_ESSENCES.has(type);
  }
  const language = element.getAttribute("language");
  return (
    language === null ||
    language === "" ||
    JAVASCRIPT_MIME_TYPE_ESSENCES.has(`text/${asciiLowercase(language)}`)
  );
}

interface TextDecoderInstance {
  decode(input?: Uint8Array): string;
}

type TextDecoderConstructor = new (label?: string) => TextDecoderInstance;

const platform = globalThis as typeof globalThis & {
  readonly TextDecoder: TextDecoderConstructor;
};

function decodeClassicScript(
  resource: Resource,
  element: HTMLScriptElement,
): string {
  const encoding =
    resource.encoding ??
    (element.charset === "" ? undefined : element.charset) ??
    element.ownerDocument?.characterSet ??
    "utf-8";
  return new platform.TextDecoder(encoding).decode(resource.body);
}

function asciiLowercase(value: string): string {
  return value.replace(/[A-Z]/g, (character) => character.toLowerCase());
}

function stripASCIIWhitespace(value: string): string {
  return value.replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, "");
}
