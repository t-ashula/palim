import type { Document, Element, EventTarget } from "@palim/core";
import {
  associateLinkedStyleSheet,
  createHTMLDocumentWithContentType,
  descendantElements,
  documentImplementation,
  Event,
  HTMLIFrameElement,
  HTMLLinkElement,
  HTMLScriptElement,
  HTMLStyleElement,
  importRulesForStyleSheet,
  originFromURL,
  parseHTMLIntoDocumentAsync,
  parseXML,
  removeStyleSheetForElement,
  setHTMLIFrameElementContentWindow,
  URL,
} from "@palim/core";
import { updateDocumentLayout } from "@palim/layout";

import { loadResource } from "./blob-url.js";
import { decodeHTMLBytes } from "./html-byte-input.js";
import type { Window, WindowOptions } from "./window.js";
import {
  createChildWindow,
  createWindow,
  createWindowForDocument,
  detachWindow,
  replaceWindowDocument,
  scheduleWindowTimeout,
  windowViewport,
} from "./window.js";

export interface Resource {
  readonly body: Uint8Array;
  readonly url?: string | URL;
  readonly encoding?: string;
  readonly mimeType?: string;
  readonly contentLanguage?: string;
}

function isXMLMIMEType(mimeType: string): boolean {
  const slash = mimeType.indexOf("/");
  return (
    mimeType === "text/xml" ||
    mimeType === "application/xml" ||
    (slash > 0 && mimeType.slice(slash + 1).endsWith("+xml"))
  );
}

export interface ResourceLoader {
  load(url: URL): Promise<Resource>;
}

export interface WindowScripting {
  createChild(
    window: Window,
    resourceLoader: ResourceLoader | null,
  ): WindowScripting;
  processScript(element: unknown): Promise<void> | void;
  processElement(element: unknown): void;
  processJavaScriptURL(url: string): string | null;
  waitForPendingScripts(): Promise<void>;
  dispatchEvent(target: EventTarget, event: Event): boolean;
}

export interface WindowDocumentOptions extends WindowOptions {
  readonly resourceLoader?: ResourceLoader;
}

interface IFrameState {
  readonly loader: WindowDocumentLoader;
  scripting: WindowScripting | null;
  navigation: number;
}

interface StyleElementState {
  generation: number;
  key?: string;
}

interface LinkElementState {
  generation: number;
  key?: string;
}

export class WindowDocumentLoader {
  readonly window: Window;
  readonly resourceLoader: ResourceLoader | null;
  readonly #pendingResourceLoads: Promise<void>[] = [];
  readonly #iframeStates = new Map<HTMLIFrameElement, IFrameState>();
  readonly #linkElementStates = new WeakMap<
    HTMLLinkElement,
    LinkElementState
  >();
  readonly #styleElementStates = new WeakMap<
    HTMLStyleElement,
    StyleElementState
  >();
  readonly #parserStyleElements = new Set<HTMLStyleElement>();
  readonly #queuedStyleElementUpdates = new WeakSet<HTMLStyleElement>();
  readonly #options: WindowDocumentOptions;
  readonly #frameElement: Element | undefined;
  readonly #parentLoader: WindowDocumentLoader | undefined;
  #scripting: WindowScripting | null = null;
  #loadingHTML = false;
  #active = true;
  #scriptingHooksInstalled = false;

  constructor(
    options: WindowDocumentOptions = {},
    document?: Document,
    parent?: Window,
    frameElement?: Element,
    parentLoader?: WindowDocumentLoader,
  ) {
    this.#options = options;
    this.#frameElement = frameElement;
    this.#parentLoader = parentLoader;
    if (parent !== undefined) {
      if (frameElement === undefined) {
        throw new TypeError("A child Window requires a frame element");
      }
      this.window = createChildWindow(parent, frameElement, options);
    } else {
      this.window =
        document === undefined
          ? createWindow(options)
          : createWindowForDocument(document, options);
    }
    this.resourceLoader = options.resourceLoader ?? null;
    this.#installDocumentHooks();
    updateDocumentLayout(this.window.document, windowViewport(this.window));
  }

  async loadHTML(
    source: string,
    scripting: WindowScripting | null,
  ): Promise<Document> {
    this.#scripting = scripting;
    this.#installScriptingDocumentHooks();
    this.#pendingResourceLoads.length = 0;
    this.#loadingHTML = true;
    try {
      return await parseHTMLIntoDocumentAsync(
        source,
        this.window.document,
        (element) => scripting?.processScript(element),
        (element) => {
          this.#processElement(element);
        },
      );
    } finally {
      this.#loadingHTML = false;
    }
  }

  async loadParsedDocument(
    scripting: WindowScripting | null,
  ): Promise<Document> {
    this.#scripting = scripting;
    this.#installScriptingDocumentHooks();
    this.#pendingResourceLoads.length = 0;
    const document = this.window.document;
    for (const element of descendantElements(document)) {
      this.#processElement(element);
      await scripting?.processScript(element);
    }
    await this.#finish(scripting);
    return document;
  }

  async #finish(scripting: WindowScripting | null): Promise<void> {
    await this.#waitForPendingResources();
    await scripting?.waitForPendingScripts();
    await this.#waitForPendingResources();
    this.window.dispatchEvent(new Event("load"));
  }

  async #waitForPendingResources(): Promise<void> {
    let index = 0;
    while (index < this.#pendingResourceLoads.length) {
      const pending = this.#pendingResourceLoads.slice(index);
      index = this.#pendingResourceLoads.length;
      await Promise.all(pending);
    }
  }

  #installDocumentHooks(): void {
    const implementation = documentImplementation(this.window.document);
    const previousParserOpenedSteps = implementation.parserOpenedSteps;
    implementation.parserOpenedSteps = () => {
      previousParserOpenedSteps?.();
      if (this.#active) {
        this.#pendingResourceLoads.length = 0;
        this.#parserStyleElements.clear();
      }
    };
    const previousParserElementSteps = implementation.parserElementSteps;
    implementation.parserElementSteps = (element) => {
      previousParserElementSteps?.(element);
      if (this.#active) {
        this.#processElement(element);
      }
    };
    const previousParserStyleElementSteps =
      implementation.parserStyleElementSteps;
    implementation.parserStyleElementSteps = (element) => {
      previousParserStyleElementSteps?.(element);
      if (this.#active && element instanceof HTMLStyleElement) {
        this.#parserStyleElements.add(element);
      }
    };
    const previousParserScriptSteps = implementation.parserScriptSteps;
    implementation.parserScriptSteps = (element) => {
      const previousResult = previousParserScriptSteps?.(element);
      if (previousResult !== undefined) {
        return previousResult.then(() => {
          if (this.#active) {
            return this.#scripting?.processScript(element);
          }
        });
      }
      if (this.#active) {
        return this.#scripting?.processScript(element);
      }
    };
    const previousParserClosedSteps = implementation.parserClosedSteps;
    implementation.parserClosedSteps = async () => {
      await previousParserClosedSteps?.();
      if (this.#active) {
        for (const element of this.#parserStyleElements) {
          this.#processStyleElement(element, true);
        }
        this.#parserStyleElements.clear();
        await this.#finish(this.#scripting);
        if (!this.#loadingHTML && this.#frameElement !== undefined) {
          if (this.#parentLoader !== undefined) {
            this.#parentLoader.#dispatchEvent(
              this.#frameElement,
              new Event("load"),
            );
          }
        }
      }
    };
    const previousPostConnectionSteps = implementation.postConnectionSteps;
    implementation.postConnectionSteps = (node) => {
      previousPostConnectionSteps?.(node);
      if (this.#active && node instanceof HTMLIFrameElement) {
        this.#connectIFrame(node);
      }
      if (this.#active && node instanceof HTMLLinkElement) {
        this.#processLinkElement(node);
      }
    };

    const previousRemovingSteps = implementation.removingSteps;
    implementation.removingSteps = (node, isSubtreeRoot, oldAncestor) => {
      previousRemovingSteps?.(node, isSubtreeRoot, oldAncestor);
      if (this.#active && node instanceof HTMLIFrameElement) {
        this.#disconnectIFrame(node);
      }
      if (this.#active && node instanceof HTMLStyleElement) {
        this.#invalidateStyleElement(node);
      }
      if (this.#active && node instanceof HTMLLinkElement) {
        this.#invalidateLinkElement(node);
      }
    };

    const previousChildrenChangedSteps = implementation.childrenChangedSteps;
    implementation.childrenChangedSteps = (node) => {
      previousChildrenChangedSteps?.(node);
      if (this.#active && node instanceof HTMLStyleElement) {
        this.#queueStyleElementUpdate(node);
      }
    };

    const previousAttributeChangedSteps = implementation.attributeChangedSteps;
    implementation.attributeChangedSteps = (element, localName, namespace) => {
      previousAttributeChangedSteps?.(element, localName, namespace);
      if (
        this.#active &&
        namespace === null &&
        element instanceof HTMLIFrameElement &&
        element.isConnected &&
        (localName === "srcdoc" ||
          (localName === "src" && !element.hasAttribute("srcdoc")))
      ) {
        const state = this.#iframeStates.get(element);
        if (state !== undefined) {
          this.#queueIFrameNavigation(element, state, false);
        }
      }
      if (
        this.#active &&
        namespace === null &&
        element instanceof HTMLLinkElement &&
        element.isConnected &&
        (localName === "href" ||
          localName === "rel" ||
          localName === "title" ||
          localName === "disabled")
      ) {
        this.#processLinkElement(element);
      }
    };
  }

  #installScriptingDocumentHooks(): void {
    if (this.#scriptingHooksInstalled) {
      return;
    }
    this.#scriptingHooksInstalled = true;
    const implementation = documentImplementation(this.window.document);
    const previousPostConnectionSteps = implementation.postConnectionSteps;
    implementation.postConnectionSteps = (node) => {
      previousPostConnectionSteps?.(node);
      if (this.#active && node instanceof HTMLStyleElement) {
        this.#processStyleElement(node, this.#loadingHTML);
      }
      if (this.#active && node instanceof HTMLLinkElement) {
        this.#processLinkElement(node);
      }
    };
  }

  #connectIFrame(element: HTMLIFrameElement): void {
    if (this.#iframeStates.has(element)) {
      return;
    }
    const loader = new WindowDocumentLoader(
      {
        ...(this.#options.consoleHandler === undefined
          ? {}
          : { consoleHandler: this.#options.consoleHandler }),
        ...(this.resourceLoader === null
          ? {}
          : { resourceLoader: this.resourceLoader }),
      },
      undefined,
      this.window,
      element,
      this,
    );
    const state = {
      loader,
      scripting:
        this.#scripting?.createChild(loader.window, this.resourceLoader) ??
        null,
      navigation: 0,
    };
    loader.#scripting = state.scripting;
    this.#iframeStates.set(element, state);
    setHTMLIFrameElementContentWindow(element, loader.window);
    this.#queueIFrameNavigation(element, state, true);
  }

  #disconnectIFrame(element: HTMLIFrameElement): void {
    const state = this.#iframeStates.get(element);
    if (state === undefined) {
      return;
    }
    state.navigation += 1;
    state.loader.#dispose();
    detachWindow(state.loader.window);
    setHTMLIFrameElementContentWindow(element, null);
    this.#iframeStates.delete(element);
  }

  #dispose(): void {
    if (!this.#active) {
      return;
    }
    this.#active = false;
    for (const [element, state] of this.#iframeStates) {
      state.navigation += 1;
      state.loader.#dispose();
      detachWindow(state.loader.window);
      setHTMLIFrameElementContentWindow(element, null);
    }
    this.#iframeStates.clear();
  }

  #queueIFrameNavigation(
    element: HTMLIFrameElement,
    state: IFrameState,
    initialInsertion: boolean,
  ): void {
    state.navigation += 1;
    const navigation = state.navigation;
    this.#pendingResourceLoads.push(
      this.#navigateIFrame(element, state, navigation, initialInsertion),
    );
  }

  async #navigateIFrame(
    element: HTMLIFrameElement,
    state: IFrameState,
    navigation: number,
    initialInsertion: boolean,
  ): Promise<void> {
    if (element.hasAttribute("srcdoc")) {
      this.#prepareChildDocument(element, state, new URL("about:srcdoc"), true);
      await state.loader.loadHTML(
        element.getAttribute("srcdoc") ?? "",
        state.scripting,
      );
      this.#finishIFrameNavigation(element, state, navigation);
      return;
    }

    const source = element.getAttribute("src");
    let url = new URL("about:blank");
    if (source !== null && source.trim() !== "") {
      try {
        url = new URL(source, element.ownerDocument?.baseURI ?? "about:blank");
      } catch {
        // An invalid src leaves the initial about:blank document in place.
      }
    }

    if (inclusiveAncestorWindowHasURL(this.window, url)) {
      if (url.href === "about:blank" && initialInsertion) {
        this.#finishIFrameNavigation(element, state, navigation);
      }
      return;
    }

    if (url.href === "about:blank" && initialInsertion) {
      this.#finishIFrameNavigation(element, state, navigation);
      return;
    }
    if (url.href === "about:blank") {
      this.#prepareChildDocument(element, state, url, true);
      await state.loader.loadHTML("", state.scripting);
      this.#finishIFrameNavigation(element, state, navigation);
      return;
    }
    if (url.protocol === "javascript:") {
      const source = state.scripting?.processJavaScriptURL(url.href) ?? null;
      if (source !== null) {
        const previous = documentImplementation(state.loader.window.document);
        const documentURL = new URL(previous.url.href);
        const aboutBaseURL =
          previous.aboutBaseURL === null
            ? null
            : new URL(previous.aboutBaseURL.href);
        const origin = previous.origin;
        this.#replaceChildDocument(
          state,
          createHTMLDocumentWithContentType("text/html"),
        );
        const replacement = documentImplementation(
          state.loader.window.document,
        );
        replacement.url = documentURL;
        replacement.aboutBaseURL = aboutBaseURL;
        replacement.origin = origin;
        replacement.scriptingMode =
          state.scripting === null ? "disabled" : "enabled";
        await state.loader.loadHTML(source, state.scripting);
      }
      this.#finishIFrameNavigation(element, state, navigation);
      return;
    }

    try {
      const loaded = loadResource(this.resourceLoader, new URL(url.href));
      if (loaded.type !== "resource") {
        this.#finishIFrameNavigation(element, state, navigation);
        return;
      }
      const resource = await loaded.resource;
      if (!this.#isCurrentIFrameNavigation(element, state, navigation)) {
        return;
      }
      if (!(resource.body instanceof Uint8Array)) {
        this.#finishIFrameNavigation(element, state, navigation);
        return;
      }
      const finalURL =
        resource.url === undefined ? url : new URL(resource.url, url);
      const mimeType = resource.mimeType ?? "text/html";
      const decoded = decodeHTMLBytes(resource.body, {
        ...(resource.encoding === undefined
          ? {}
          : { transportEncoding: resource.encoding }),
      });
      if (isXMLMIMEType(mimeType)) {
        this.#replaceChildDocument(state, parseXML(decoded.text, mimeType));
        this.#prepareChildDocument(
          element,
          state,
          finalURL,
          false,
          resource.contentLanguage,
        );
        documentImplementation(state.loader.window.document).encoding =
          decoded.encoding;
        await state.loader.loadParsedDocument(state.scripting);
      } else if (mimeType === "text/html") {
        this.#prepareChildDocument(
          element,
          state,
          finalURL,
          false,
          resource.contentLanguage,
        );
        documentImplementation(state.loader.window.document).encoding =
          decoded.encoding;
        await state.loader.loadHTML(decoded.text, state.scripting);
      } else {
        this.#replaceChildDocument(
          state,
          createHTMLDocumentWithContentType(mimeType),
        );
        this.#prepareChildDocument(
          element,
          state,
          finalURL,
          false,
          resource.contentLanguage,
        );
        documentImplementation(state.loader.window.document).encoding =
          decoded.encoding;
        await state.loader.loadHTML("", state.scripting);
      }
    } catch {
      // Like browsers, iframe load does not expose network failure details.
    }
    this.#finishIFrameNavigation(element, state, navigation);
  }

  #prepareChildDocument(
    element: HTMLIFrameElement,
    state: IFrameState,
    url: URL,
    inheritsOrigin: boolean,
    contentLanguage: string | null = null,
  ): void {
    const implementation = documentImplementation(state.loader.window.document);
    implementation.url = new URL(url.href);
    implementation.transportDefaultLanguage = contentLanguage;
    implementation.aboutBaseURL = inheritsOrigin
      ? new URL(element.ownerDocument?.baseURI ?? this.window.document.baseURI)
      : null;
    implementation.origin = inheritsOrigin
      ? documentImplementation(this.window.document).origin
      : originFromURL(url);
    implementation.scriptingMode =
      state.scripting === null ? "disabled" : "enabled";
  }

  #replaceChildDocument(state: IFrameState, document: Document): void {
    replaceWindowDocument(state.loader.window, document);
    state.loader.#installDocumentHooks();
    updateDocumentLayout(
      state.loader.window.document,
      windowViewport(state.loader.window),
    );
    state.scripting =
      this.#scripting?.createChild(state.loader.window, this.resourceLoader) ??
      null;
    state.loader.#scripting = state.scripting;
  }

  #finishIFrameNavigation(
    element: HTMLIFrameElement,
    state: IFrameState,
    navigation: number,
  ): void {
    if (this.#isCurrentIFrameNavigation(element, state, navigation)) {
      this.#dispatchEvent(element, new Event("load"));
    }
  }

  #dispatchEvent(target: EventTarget, event: Event): boolean {
    return (
      this.#scripting?.dispatchEvent(target, event) ??
      target.dispatchEvent(event)
    );
  }

  #isCurrentIFrameNavigation(
    element: HTMLIFrameElement,
    state: IFrameState,
    navigation: number,
  ): boolean {
    return (
      this.#active &&
      element.isConnected &&
      this.#iframeStates.get(element) === state &&
      state.navigation === navigation
    );
  }

  #processElement(element: Element): void {
    this.#scripting?.processElement(element);
    if (element instanceof HTMLIFrameElement) {
      if (element.isConnected) {
        this.#connectIFrame(element);
      }
      return;
    }
    if (element instanceof HTMLStyleElement) {
      this.#processStyleElement(element);
      return;
    }
    if (element instanceof HTMLLinkElement && isStylesheetLink(element)) {
      this.#processLinkElement(element);
      return;
    }
    for (const value of resourceURLs(element)) {
      this.#pendingResourceLoads.push(this.#loadResource(element, value));
    }
  }

  #processStyleElement(
    element: HTMLStyleElement,
    processDuringParsing = false,
  ): void {
    if (this.#loadingHTML && !processDuringParsing) {
      this.#invalidateStyleElement(element);
      return;
    }
    if (!element.isConnected) {
      this.#invalidateStyleElement(element);
      return;
    }
    const type = element.getAttribute("type");
    if (type !== null && type !== "" && type.toLowerCase() !== "text/css") {
      this.#invalidateStyleElement(element);
      return;
    }
    const sheet = element.sheet;
    if (sheet === null) {
      this.#invalidateStyleElement(element);
      return;
    }
    const key = `${type?.toLowerCase() ?? ""}\u0000${element.textContent ?? ""}`;
    const generation = this.#beginStyleElementProcessing(element, key);
    if (generation === null) {
      return;
    }
    const importRules = importRulesForStyleSheet(sheet);
    if (importRules.length > 0) {
      const loading = this.#loadStyleImports(element, generation, importRules);
      this.#pendingResourceLoads.push(loading);
      return;
    }
    const loading = new Promise<void>((resolve) => {
      scheduleWindowTimeout(
        this.window,
        () => {
          const state = this.#styleElementStates.get(element);
          if (
            this.#active &&
            element.isConnected &&
            element.ownerDocument === this.window.document &&
            state?.generation === generation
          ) {
            this.#dispatchEvent(element, new Event("load"));
          }
          resolve();
        },
        0,
      );
    });
    this.#pendingResourceLoads.push(loading);
  }

  #queueStyleElementUpdate(element: HTMLStyleElement): void {
    this.#invalidateStyleElement(element);
    if (this.#queuedStyleElementUpdates.has(element)) {
      return;
    }
    this.#queuedStyleElementUpdates.add(element);
    const update = new Promise<void>((resolve) => {
      scheduleWindowTimeout(
        this.window,
        () => {
          this.#queuedStyleElementUpdates.delete(element);
          this.#processStyleElement(element);
          resolve();
        },
        0,
      );
    });
    this.#pendingResourceLoads.push(update);
  }

  async #loadStyleImports(
    element: HTMLStyleElement,
    generation: number,
    importRules: ReturnType<typeof importRulesForStyleSheet>,
  ): Promise<void> {
    let eventType = "load";
    try {
      await Promise.all(
        importRules.map((rule) =>
          this.#loadStyleImport(rule, element.baseURI, new Set()),
        ),
      );
    } catch {
      eventType = "error";
    }
    const state = this.#styleElementStates.get(element);
    if (
      this.#active &&
      element.isConnected &&
      element.ownerDocument === this.window.document &&
      state?.generation === generation
    ) {
      this.#dispatchEvent(element, new Event(eventType));
    }
  }

  async #loadStyleImport(
    rule: ReturnType<typeof importRulesForStyleSheet>[number],
    fallbackBaseURL: string,
    ancestors: ReadonlySet<string>,
  ): Promise<void> {
    const resourceURL = new URL(
      rule.href,
      rule.parentStyleSheet?.baseURL ?? fallbackBaseURL,
    );
    if (ancestors.has(resourceURL.href)) {
      return;
    }
    const importedAncestors = new Set(ancestors);
    importedAncestors.add(resourceURL.href);
    const loaded = loadResource(this.resourceLoader, resourceURL);
    if (loaded.type !== "resource") {
      throw new Error("The imported style sheet could not be loaded");
    }
    const resource = await loaded.resource;
    if (!(resource.body instanceof Uint8Array)) {
      throw new Error("The imported style sheet has no byte body");
    }
    const finalURL =
      resource.url === undefined
        ? resourceURL
        : new URL(resource.url, resourceURL);
    const decoded = decodeHTMLBytes(resource.body, {
      ...(resource.encoding === undefined
        ? {}
        : { transportEncoding: resource.encoding }),
    });
    rule.setLoadedStyleSheet(
      decoded.text,
      finalURL.href,
      isDocumentOrigin(this.window.document, finalURL),
    );
    const importedSheet = rule.styleSheet;
    await Promise.all(
      importRulesForStyleSheet(importedSheet).map((childRule) =>
        this.#loadStyleImport(
          childRule,
          importedSheet.baseURL ?? fallbackBaseURL,
          importedAncestors,
        ),
      ),
    );
  }

  #beginStyleElementProcessing(
    element: HTMLStyleElement,
    key: string,
  ): number | null {
    const current = this.#styleElementStates.get(element);
    if (current?.key === key) {
      return null;
    }
    const generation = (current?.generation ?? 0) + 1;
    this.#styleElementStates.set(element, { generation, key });
    return generation;
  }

  #invalidateStyleElement(element: HTMLStyleElement): number {
    const generation =
      (this.#styleElementStates.get(element)?.generation ?? 0) + 1;
    this.#styleElementStates.set(element, { generation });
    return generation;
  }

  #processLinkElement(element: HTMLLinkElement): void {
    const key = stylesheetLinkKey(element);
    if (!element.isConnected || key === null || element.disabled) {
      this.#invalidateLinkElement(element);
      removeStyleSheetForElement(element);
      return;
    }
    const current = this.#linkElementStates.get(element);
    if (current?.key === key) {
      const sheet = element.sheet;
      if (sheet !== null) {
        sheet.disabled = linkedStyleSheetDisabled(element);
      }
      return;
    }
    const generation = (current?.generation ?? 0) + 1;
    this.#linkElementStates.set(element, { generation, key });
    this.#pendingResourceLoads.push(
      this.#loadStylesheetLink(element, generation, key),
    );
  }

  async #loadStylesheetLink(
    element: HTMLLinkElement,
    generation: number,
    key: string,
  ): Promise<void> {
    let eventType = "load";
    try {
      const href = element.getAttribute("href");
      if (href === null || href === "") {
        throw new Error("The style sheet URL is missing");
      }
      const resourceURL = new URL(href, baseURL(element));
      const loaded = loadResource(this.resourceLoader, resourceURL);
      if (loaded.type !== "resource") {
        throw new Error("The style sheet could not be loaded");
      }
      const resource = await loaded.resource;
      if (!(resource.body instanceof Uint8Array)) {
        throw new Error("The style sheet has no byte body");
      }
      if (
        resource.mimeType !== undefined &&
        resource.mimeType.toLowerCase() !== "text/css"
      ) {
        throw new Error("The style sheet response has a non-CSS MIME type");
      }
      const finalURL =
        resource.url === undefined
          ? resourceURL
          : new URL(resource.url, resourceURL);
      const state = this.#linkElementStates.get(element);
      if (
        !this.#active ||
        !element.isConnected ||
        element.ownerDocument !== this.window.document ||
        state?.generation !== generation ||
        stylesheetLinkKey(element) !== key
      ) {
        return;
      }
      const decoded = decodeHTMLBytes(resource.body, {
        ...(resource.encoding === undefined
          ? {}
          : { transportEncoding: resource.encoding }),
      });
      const sheet = associateLinkedStyleSheet(
        element,
        decoded.text,
        finalURL.href,
        linkedStyleSheetDisabled(element),
        () => undefined,
        isDocumentOrigin(this.window.document, finalURL),
      );
      await Promise.all(
        importRulesForStyleSheet(sheet).map((rule) =>
          this.#loadStyleImport(rule, finalURL.href, new Set([finalURL.href])),
        ),
      );
    } catch {
      eventType = "error";
    }
    const state = this.#linkElementStates.get(element);
    if (
      this.#active &&
      element.isConnected &&
      element.ownerDocument === this.window.document &&
      state?.generation === generation &&
      stylesheetLinkKey(element) === key
    ) {
      this.#dispatchEvent(element, new Event(eventType));
    }
  }

  #invalidateLinkElement(element: HTMLLinkElement): number {
    const generation =
      (this.#linkElementStates.get(element)?.generation ?? 0) + 1;
    this.#linkElementStates.set(element, { generation });
    removeStyleSheetForElement(element);
    return generation;
  }

  async #loadResource(element: Element, value: string): Promise<void> {
    if (this.resourceLoader === null) {
      return;
    }
    let resourceURL: URL;
    try {
      resourceURL = new URL(value, baseURL(element));
    } catch {
      return;
    }
    try {
      await this.resourceLoader.load(new URL(resourceURL.href));
    } catch {
      // A subresource failure does not abort loading the document.
    }
  }
}

function inclusiveAncestorWindowHasURL(window: Window, url: URL): boolean {
  const target = urlWithoutFragment(url);
  let ancestor = window;
  for (;;) {
    if (urlWithoutFragment(new URL(ancestor.document.URL)) === target) {
      return true;
    }
    if (ancestor.parent === ancestor) {
      return false;
    }
    ancestor = ancestor.parent;
  }
}

function urlWithoutFragment(url: URL): string {
  const copy = new URL(url.href);
  copy.hash = "";
  return copy.href;
}

function baseURL(element: Element): URL {
  const document = element.ownerDocument;
  const fallback = new URL(document?.URL ?? "about:blank");
  const value = document?.querySelector("base[href]")?.getAttribute("href");
  if (value === null || value === undefined) {
    return fallback;
  }
  try {
    return new URL(value, fallback);
  } catch {
    return fallback;
  }
}

function resourceURLs(element: Element): string[] {
  if (element instanceof HTMLScriptElement) {
    return [];
  }
  switch (element.localName) {
    case "link": {
      const rel = new Set(
        (element.getAttribute("rel") ?? "")
          .toLowerCase()
          .split(/[\t\n\f\r ]+/u),
      );
      const loadsResource = [
        "icon",
        "modulepreload",
        "prefetch",
        "preload",
        "stylesheet",
      ].some((token) => rel.has(token));
      return loadsResource ? resourceAttribute(element, "href") : [];
    }
    case "img":
      return resourceAttribute(element, "src");
    case "input":
      return (element.getAttribute("type") ?? "").toLowerCase() === "image"
        ? resourceAttribute(element, "src")
        : [];
    case "frame":
    case "embed":
    case "audio":
    case "source":
    case "track":
      return resourceAttribute(element, "src");
    case "object":
      return resourceAttribute(element, "data");
    case "video":
      return [
        ...resourceAttribute(element, "src"),
        ...resourceAttribute(element, "poster"),
      ];
    default:
      return [];
  }
}

function isStylesheetLink(element: HTMLLinkElement): boolean {
  return (element.getAttribute("rel") ?? "")
    .toLowerCase()
    .split(/[\t\n\f\r ]+/u)
    .includes("stylesheet");
}

function isAlternateStyleSheetLink(element: HTMLLinkElement): boolean {
  return (element.getAttribute("rel") ?? "")
    .toLowerCase()
    .split(/[\t\n\f\r ]+/u)
    .includes("alternate");
}

function stylesheetLinkKey(element: HTMLLinkElement): string | null {
  const href = element.getAttribute("href");
  if (!isStylesheetLink(element) || href === null || href === "") {
    return null;
  }
  return [baseURL(element).href, href].join("\u0000");
}

function linkedStyleSheetDisabled(element: HTMLLinkElement): boolean {
  return (
    element.disabled ||
    (isAlternateStyleSheetLink(element) && !element.explicitlyEnabled)
  );
}

function isDocumentOrigin(document: Document, url: URL): boolean {
  const documentOrigin = documentImplementation(document).origin;
  const resourceOrigin = originFromURL(url);
  return (
    documentOrigin.type === "tuple" &&
    resourceOrigin.type === "tuple" &&
    documentOrigin.scheme === resourceOrigin.scheme &&
    documentOrigin.host === resourceOrigin.host &&
    documentOrigin.port === resourceOrigin.port
  );
}

function resourceAttribute(element: Element, attribute: string): string[] {
  const value = element.getAttribute(attribute);
  return value === null || value === "" ? [] : [value];
}
