import { readFileSync } from "node:fs";

import { Document, Event, WINDOW_EVENT_HANDLER_NAMES } from "@palim/core";
import { Engine262Adapter } from "@palim/engine262";
import { updateDocumentLayout } from "@palim/layout";
import { createWindow, windowViewport } from "@palim/window";
import { describe, expect, it } from "vitest";

import type {
  EngineRealm,
  JavaScriptEngineAdapter,
} from "../../src/javascript-engine/adapter.js";
import { normal } from "../../src/javascript-engine/adapter.js";
import {
  WindowScriptEnvironment,
  WindowScriptEventLoop,
} from "../../src/javascript-engine/window-classic-script.js";
import { WindowRealmBinding } from "../../src/javascript-engine/window-realm-binding.js";

function evaluate(
  engine: JavaScriptEngineAdapter,
  realm: EngineRealm,
  source: string,
): void {
  const result = engine.evaluate(realm, source);
  if (result.type === "throw") {
    throw new Error(engine.exceptionMessage(realm, result.value));
  }
}

function fixture(name: string): string {
  return readFileSync(
    new URL(`../fixtures/window-realm-binding/${name}`, import.meta.url),
    "utf8",
  );
}

describe("WindowRealmBinding", () => {
  it("exposes Window.onload in the page realm", () => {
    const window = createWindow();
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, window);

    evaluate(
      engine,
      binding.realm,
      `
        if (onload !== null) throw new Error("onload was not initially null");
        onload = function (event) {
          document.documentElement.setAttribute(
            "data-window-load",
            [this === window, event.target === window, event.type].join(","),
          );
        };
      `,
    );
    window.dispatchEvent(new Event("load"));

    expect(
      window.document.documentElement?.getAttribute("data-window-load"),
    ).toBe("true,true,load");
  });

  it("exposes CSS in the page realm", () => {
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, createWindow());
    const otherBinding = new WindowRealmBinding(engine, createWindow());

    evaluate(engine, binding.realm, fixture("css.js"));
    evaluate(engine, binding.realm, "CSS.realmState = 1");
    evaluate(
      engine,
      otherBinding.realm,
      'if ("realmState" in CSS) throw new Error("CSS state was shared")',
    );
  });

  it("exposes Document and Window Selection state", () => {
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, createWindow());

    evaluate(engine, binding.realm, fixture("selection.js"));
  });

  it("exposes Window Trusted Types policy state", () => {
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, createWindow());

    evaluate(engine, binding.realm, fixture("trusted-types.js"));
  });

  it("applies Trusted Types policies to HTML parsing sinks", () => {
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, createWindow());

    evaluate(
      engine,
      binding.realm,
      fixture("trusted-types-html-parsing-sinks.js"),
    );
  });

  it("rejects unvetted parser options when the default callback is missing", () => {
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, createWindow());

    evaluate(
      engine,
      binding.realm,
      fixture("trusted-types-html-parsing-sinks-no-parser-options.js"),
    );
  });

  it("exposes Blob, File, and binary FormData entries", () => {
    const window = createWindow();
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, window);

    evaluate(engine, binding.realm, fixture("blob-file.js"));
  });

  it("constructs FormData from form-associated custom elements", () => {
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, createWindow());

    evaluate(engine, binding.realm, fixture("form-associated-form-data.js"));
  });

  it("exposes Element geometry in the page realm", () => {
    const window = createWindow({ viewport: { width: 640, height: 480 } });
    updateDocumentLayout(window.document, windowViewport(window));
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, window);

    evaluate(engine, binding.realm, fixture("element-geometry.js"));
  });

  it("exposes computed styles in the page realm", () => {
    const window = createWindow();
    const element = window.document.createElement("div");
    element.setAttribute("id", "target");
    element.setAttribute("style", "display: none; width: 30px");
    window.document.body?.append(element);
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, window);

    evaluate(engine, binding.realm, fixture("computed-style.js"));
  });

  it("exposes the Window animation frame provider", () => {
    const window = createWindow();
    const engine = new Engine262Adapter();
    let currentTime = 100;
    const renderingOpportunities: (() => void)[] = [];
    const eventLoop = new WindowScriptEventLoop(engine, {
      currentTime: () => currentTime,
      scheduleRenderingOpportunity: (_settings, callback) => {
        renderingOpportunities.push(callback);
      },
    });
    const environment = new WindowScriptEnvironment(engine, window, eventLoop);

    evaluate(
      engine,
      environment.binding.realm,
      fixture("animation-frame-provider.js"),
    );

    expect(renderingOpportunities).toHaveLength(1);
    currentTime = 116;
    renderingOpportunities.shift()?.();
    expect(
      window.document.body?.getAttribute("data-animation-frame-calls"),
    ).toBe("first:16:true|error:frame failure|second:16|microtask");

    expect(renderingOpportunities).toHaveLength(1);
    currentTime = 132;
    renderingOpportunities.shift()?.();
    expect(
      window.document.body?.getAttribute("data-animation-frame-calls"),
    ).toBe("first:16:true|error:frame failure|second:16|microtask|next:32");
  });

  it("exposes live Window named properties", () => {
    const window = createWindow();
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, window);

    evaluate(
      engine,
      binding.realm,
      fixture("exposes-window-named-properties.js"),
    );
  });

  it("constructs realm-local Document platform objects", () => {
    const window = createWindow();
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, window);
    const documents: Document[] = [];
    const record = engine.createFunction(
      binding.realm,
      "recordConstructedDocument",
      1,
      (_thisValue, argumentsList) => {
        const document = binding.dom.interfaceObject(
          argumentsList[0] ?? engine.fromPrimitive(undefined),
        );
        if (document instanceof Document) {
          documents.push(document);
        }
        return normal(engine.fromPrimitive(undefined));
      },
    );
    engine.initializeDataProperty(
      engine.globalObject(binding.realm),
      "recordConstructedDocument",
      record,
      { configurable: true, enumerable: true, writable: true },
    );

    evaluate(engine, binding.realm, fixture("document-constructor.js"));

    expect(documents).toHaveLength(1);
    expect(documents[0]?.documentElement?.localName).toBe("root");
  });

  it("keeps body Window event handlers null without a browsing context", () => {
    const window = createWindow();
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, window);
    const names = [
      ...WINDOW_EVENT_HANDLER_NAMES,
      "blur",
      "error",
      "focus",
      "load",
      "resize",
      "scroll",
    ].map((eventType) => `on${eventType}`);

    evaluate(
      engine,
      binding.realm,
      `
        const detached = document.implementation.createHTMLDocument();
        const names = ${JSON.stringify(names)};
        for (const name of names) {
          detached.body[name] = "1 + 2";
          if (detached.body[name] !== null) {
            throw new Error(name + " was retained without a Window");
          }
        }
      `,
    );
  });

  it("uses Window and WindowProxy as the realm globals", () => {
    const window = createWindow();
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, window);

    expect(engine.globalThis(binding.realm)).not.toBe(
      engine.globalObject(binding.realm),
    );

    evaluate(
      engine,
      binding.realm,
      `
        if (
          globalThis !== window ||
          window !== self ||
          window !== frames ||
          this !== window
        ) {
          throw new Error("WindowProxy global identity is invalid");
        }
        if (!(window instanceof Window)) {
          throw new Error("window is not a Window");
        }
        if (Object.getPrototypeOf(window) !== Window.prototype) {
          throw new Error("Window prototype is invalid");
        }
        if (
          window.document !== document ||
          document.defaultView !== window ||
          top !== window ||
          parent !== window ||
          frameElement !== null
        ) {
          throw new Error("Window and Document relationships are invalid");
        }
      `,
    );
  });

  it("defines global interface members with Window descriptors", () => {
    const window = createWindow();
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, window);

    evaluate(
      engine,
      binding.realm,
      `
        const expected = {
          window: [false, false],
          self: [true, true],
          frames: [true, true],
          document: [false, false],
          top: [false, false],
          parent: [true, true],
          frameElement: [true, false],
        };
        for (const [name, [configurable, replaceable]] of Object.entries(
          expected,
        )) {
          const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
          if (
            typeof descriptor.get !== "function" ||
            (typeof descriptor.set === "function") !== replaceable ||
            descriptor.configurable !== configurable ||
            !descriptor.enumerable
          ) {
            throw new Error(name + " property descriptor is invalid");
          }
        }

        window.self = "self replacement";
        window.frames = "frames replacement";
        window.parent = "parent replacement";
        for (const [name, value] of [
          ["self", "self replacement"],
          ["frames", "frames replacement"],
          ["parent", "parent replacement"],
        ]) {
          const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
          if (
            descriptor.value !== value ||
            !descriptor.configurable ||
            !descriptor.enumerable ||
            !descriptor.writable
          ) {
            throw new Error(name + " was not replaced by a data property");
          }
        }
      `,
    );
  });

  it("creates replaceable property failures in the setter realm", () => {
    const engine = new Engine262Adapter();
    const first = new WindowRealmBinding(engine, createWindow());
    const second = new WindowRealmBinding(engine, createWindow());

    evaluate(
      engine,
      first.realm,
      `
        const selfDescriptor = Object.getOwnPropertyDescriptor(
          globalThis,
          "self",
        );
        Object.defineProperty(globalThis, "self", {
          ...selfDescriptor,
          configurable: false,
        });
        globalThis.savedSelfSetter = selfDescriptor.set;
      `,
    );
    const setter = engine.get(
      first.realm,
      engine.globalObject(first.realm),
      "savedSelfSetter",
    );
    const firstTypeError = engine.get(
      first.realm,
      engine.globalObject(first.realm),
      "TypeError",
    );
    expect(setter.type).toBe("normal");
    expect(firstTypeError.type).toBe("normal");
    if (setter.type === "throw" || firstTypeError.type === "throw") {
      return;
    }
    engine.initializeDataProperty(
      engine.globalObject(second.realm),
      "firstWindow",
      engine.globalThis(first.realm),
      { configurable: true, enumerable: true, writable: true },
    );
    engine.initializeDataProperty(
      engine.globalObject(second.realm),
      "firstSelfSetter",
      setter.value,
      { configurable: true, enumerable: true, writable: true },
    );
    engine.initializeDataProperty(
      engine.globalObject(second.realm),
      "FirstTypeError",
      firstTypeError.value,
      { configurable: true, enumerable: true, writable: true },
    );

    evaluate(
      engine,
      second.realm,
      `
        let replacementError;
        try {
          firstSelfSetter.call(firstWindow, "replacement");
        } catch (error) {
          replacementError = error;
        }
        if (!(replacementError instanceof FirstTypeError)) {
          throw new Error("replacement did not throw the setter realm TypeError");
        }
        if (replacementError instanceof TypeError) {
          throw new Error("replacement used the caller realm TypeError");
        }
        if (firstWindow.self !== firstWindow) {
          throw new Error("rejected replacement changed Window.self");
        }
      `,
    );
  });

  it("exposes the active document Location", () => {
    const window = createWindow({
      url: "https://example.com/path?query#fragment",
    });
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, window);

    evaluate(
      engine,
      binding.realm,
      `
        if (
          !(location instanceof Location) ||
          location.href !== "https://example.com/path?query#fragment" ||
          location.origin !== "https://example.com" ||
          location.pathname !== "/path" ||
          location.search !== "?query" ||
          location.hash !== "#fragment" ||
          location.toString() !== location.href
        ) {
          throw new Error("Location is invalid");
        }
      `,
    );
  });

  it("shares DOM state between the host and engine realm", () => {
    const window = createWindow();
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, window);
    window.document.body?.setAttribute("data-host", "before");

    evaluate(
      engine,
      binding.realm,
      `
        if (document.body.getAttribute("data-host") !== "before") {
          throw new Error("host mutation was not visible");
        }
        document.body.setAttribute("data-engine", "after");
        document.body.innerHTML = "<main>connected</main>";
      `,
    );

    expect(window.document.body?.getAttribute("data-engine")).toBe("after");
    expect(window.document.querySelector("main")?.textContent).toBe(
      "connected",
    );
  });

  it("invokes Window event callbacks with WindowProxy identity", () => {
    const window = createWindow();
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, window);

    evaluate(
      engine,
      binding.realm,
      `
        window.addEventListener("ready", function (event) {
          if (this !== window || event.currentTarget !== window) {
            throw new Error("Window event identity is invalid");
          }
          document.body.setAttribute("data-event", event.type);
        });
      `,
    );
    window.dispatchEvent(new Event("ready"));

    expect(window.document.body?.getAttribute("data-event")).toBe("ready");
  });

  it("accepts unqualified Window event operations", () => {
    const window = createWindow();
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, window);

    evaluate(
      engine,
      binding.realm,
      `
        addEventListener("ready", function (event) {
          if (this !== window || event.currentTarget !== window) {
            throw new Error("Window event identity is invalid");
          }
          document.body.setAttribute("data-event", event.type);
        });
      `,
    );
    window.dispatchEvent(new Event("ready"));

    expect(window.document.body?.getAttribute("data-event")).toBe("ready");
  });

  it("exposes ErrorEvent values in the page realm", () => {
    const window = createWindow();
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, window);

    evaluate(
      engine,
      binding.realm,
      `
        const error = { reason: "failure" };
        const event = new ErrorEvent("error", {
          bubbles: true,
          cancelable: true,
          message: "failed",
          filename: "https://example.test/script.js",
          lineno: 12,
          colno: 34,
          error,
        });
        if (
          !(event instanceof ErrorEvent) ||
          !(event instanceof Event) ||
          event.message !== "failed" ||
          event.filename !== "https://example.test/script.js" ||
          event.lineno !== 12 ||
          event.colno !== 34 ||
          event.error !== error ||
          !event.bubbles ||
          !event.cancelable
        ) {
          throw new Error("ErrorEvent is invalid");
        }
      `,
    );
  });

  it("reports page values through ErrorEvent and the special onerror call", () => {
    const window = createWindow({ url: "https://example.test/page.html" });
    const reports: { message: string; url: string }[] = [];
    window.onerror((report) => {
      reports.push(report);
    });
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, window);

    evaluate(
      engine,
      binding.realm,
      `
        if (onerror !== null || typeof reportError !== "function") {
          throw new Error("Window error members are invalid");
        }
        const error = { reason: "failure" };
        let reportedEvent;
        let listenerCalls = 0;
        addEventListener("error", function (event) {
          listenerCalls += 1;
          reportedEvent = event;
          if (
            !(event instanceof ErrorEvent) ||
            event.error !== error ||
            event.message !== "[object Object]" ||
            event.filename !== "https://example.test/page.html" ||
            event.lineno !== 0 ||
            event.colno !== 0
          ) {
            throw new Error("reported ErrorEvent is invalid");
          }
        });
        onerror = function (message, source, lineno, colno, value) {
          if (
            this !== window ||
            message !== "[object Object]" ||
            source !== "https://example.test/page.html" ||
            lineno !== 0 ||
            colno !== 0 ||
            value !== error
          ) {
            throw new Error("onerror arguments are invalid");
          }
          return true;
        };
        reportError(error);
        if (listenerCalls !== 1 || !reportedEvent.defaultPrevented) {
          throw new Error("error event cancellation is invalid");
        }
      `,
    );

    expect(reports).toEqual([
      {
        message: "[object Object]",
        url: "https://example.test/page.html",
      },
    ]);
  });

  it("prevents recursive error events while retaining host reports", () => {
    const window = createWindow({ url: "https://example.test/page.html" });
    const reports: string[] = [];
    window.onerror((report) => {
      reports.push(report.message);
    });
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, window);

    evaluate(
      engine,
      binding.realm,
      `
        const eventErrors = [];
        addEventListener("error", (event) => {
          eventErrors.push(event.error.message);
        });
        onerror = (_message, _source, _line, _column, error) => {
          if (error.message === "outer") {
            throw new Error("inner");
          }
        };
        reportError(new Error("outer"));
        if (eventErrors.join(",") !== "outer") {
          throw new Error("recursive error event was dispatched");
        }
      `,
    );

    expect(reports).toEqual(["Error: inner", "Error: outer"]);
  });

  it("keeps the reported value when diagnostic property access fails", () => {
    const window = createWindow();
    const reports: { message: string; url: string; stack?: string }[] = [];
    window.onerror((report) => {
      reports.push(report);
    });
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, window);

    evaluate(
      engine,
      binding.realm,
      `
        const marker = {};
        const error = {
          get stack() {
            reportError(new Error("diagnostic reentry"));
            throw marker;
          },
          [Symbol.toPrimitive]() { throw marker; },
        };
        let eventCalls = 0;
        addEventListener("error", (event) => {
          eventCalls += 1;
          if (event.error !== error) {
            throw new Error("reported value identity changed");
          }
        });
        onerror = (_message, _source, _line, _column, value) => {
          if (value !== error) {
            throw new Error("onerror value identity changed");
          }
          return true;
        };
        reportError(error);
        if (eventCalls !== 1) {
          throw new Error("diagnostic failure was reported recursively");
        }
      `,
    );

    expect(reports.map((report) => report.message)).toEqual([
      "Error: diagnostic reentry",
      "JavaScript execution failed",
    ]);
    expect(reports[1]).toEqual({
      message: "JavaScript execution failed",
      url: "about:blank",
    });
  });

  it("returns an unhandled host observer failure to the page", () => {
    const window = createWindow();
    window.onerror(() => {
      throw new Error("host observer failure");
    });
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, window);

    const result = engine.evaluate(
      binding.realm,
      `
        let caught;
        try {
          reportError({});
        } catch (error) {
          caught = error;
        }
        if (!(caught instanceof Error) || caught instanceof TypeError) {
          throw new Error("host observer failure used the wrong page error");
        }
        if (caught.message !== "host observer failure") {
          throw new Error("host observer failure message was not preserved");
        }
      `,
    );
    expect(result.type).toBe("normal");
  });

  it("runs Window timer callbacks", async () => {
    const window = createWindow();
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, window);

    evaluate(
      engine,
      binding.realm,
      `
        setTimeout(function (value) {
          document.body.setAttribute("data-timer", value);
        }, 0, "complete");
      `,
    );
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(window.document.body?.getAttribute("data-timer")).toBe("complete");
  });

  it("cancels Window timer callbacks through the host runtime", async () => {
    const window = createWindow();
    const engine = new Engine262Adapter();
    const binding = new WindowRealmBinding(engine, window);

    evaluate(
      engine,
      binding.realm,
      `
        const timer = setTimeout(function () {
          document.body.setAttribute("data-timer", "unexpected");
        }, 0);
        clearTimeout(timer);
      `,
    );
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(window.document.body?.getAttribute("data-timer")).toBeNull();
  });

  it("keeps separate Window realms isolated", () => {
    const engine = new Engine262Adapter();
    const firstWindow = createWindow();
    const secondWindow = createWindow();
    const first = new WindowRealmBinding(engine, firstWindow);
    const second = new WindowRealmBinding(engine, secondWindow);

    expect(first.realm).not.toBe(second.realm);
    expect(engine.globalThis(first.realm)).not.toBe(
      engine.globalThis(second.realm),
    );
    expect(engine.globalObject(first.realm)).not.toBe(
      engine.globalObject(second.realm),
    );
    expect(first.dom.platformObject(firstWindow.document)).not.toBe(
      second.dom.platformObject(secondWindow.document),
    );

    evaluate(
      engine,
      first.realm,
      `
        window.realmMarker = "first";
        document.body.setAttribute("data-window", "first");
      `,
    );
    evaluate(
      engine,
      second.realm,
      `
        if (window.realmMarker !== undefined) {
          throw new Error("Window realm state leaked");
        }
        document.body.setAttribute("data-window", "second");
      `,
    );

    expect(firstWindow.document.body?.getAttribute("data-window")).toBe(
      "first",
    );
    expect(secondWindow.document.body?.getAttribute("data-window")).toBe(
      "second",
    );
  });
});
