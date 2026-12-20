import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Document } from "@palim/core";
import * as HTML from "@palim/core";
import { DOMParser, Event } from "@palim/core";
import { Engine262Adapter } from "@palim/engine262";
import { describe, expect, it } from "vitest";

import type {
  EngineRealm,
  EngineValue,
  JavaScriptEngineAdapter,
} from "../../src/javascript-engine/adapter.js";
import { DOMRealmBinding } from "../../src/javascript-engine/dom-realm-binding.js";
import { htmlElementInterfaceConstructors } from "../../src/javascript-engine/html-element-interface-constructors.js";

interface TestRealm {
  readonly binding: DOMRealmBinding;
  readonly document: Document;
  readonly engine: JavaScriptEngineAdapter;
  readonly realm: EngineRealm;
}

const fixtureDirectory = resolve(
  import.meta.dirname,
  "../fixtures/dom-realm-binding",
);

function fixture(file: string): string {
  return readFileSync(resolve(fixtureDirectory, file), "utf8");
}

function createTestRealm(
  input: string,
  reportException: (value: EngineValue) => void = () => undefined,
): TestRealm {
  const document = new DOMParser().parseFromString(input, "text/html");
  const engine = new Engine262Adapter();
  const realm = engine.createRealm();
  const binding = new DOMRealmBinding(
    engine,
    realm,
    document,
    undefined,
    reportException,
  );
  binding.expose("testDocument", document);
  return { binding, document, engine, realm };
}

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

function copyRealmGlobal(
  engine: JavaScriptEngineAdapter,
  sourceRealm: EngineRealm,
  targetRealm: EngineRealm,
  sourceName: string,
  targetName: string,
): void {
  const value = engine.get(
    sourceRealm,
    engine.globalObject(sourceRealm),
    sourceName,
  );
  if (value.type === "throw") {
    throw new Error(engine.exceptionMessage(sourceRealm, value.value));
  }
  engine.initializeDataProperty(
    engine.globalObject(targetRealm),
    targetName,
    value.value,
    { configurable: true, enumerable: true, writable: true },
  );
}

function isConcreteHTMLElementInterface(
  value: unknown,
): value is typeof HTML.HTMLElement {
  if (typeof value !== "function") {
    return false;
  }
  const candidate = value as {
    readonly name?: unknown;
    readonly prototype?: unknown;
  };
  return (
    typeof candidate.name === "string" &&
    /^HTML.*Element$/u.test(candidate.name) &&
    candidate.prototype instanceof HTML.HTMLElement
  );
}

describe("DOMRealmBinding", () => {
  it("exposes CSSOM stylesheet objects", () => {
    const { engine, realm } = createTestRealm(
      '<style media="SCREEN, print">main { display: block }</style><main></main><aside></aside>',
    );

    expect(() => {
      evaluate(engine, realm, fixture("uses-cssom-stylesheet-objects.js"));
    }).not.toThrow();
  });

  it("exposes typed CSS rule objects", () => {
    const { engine, realm } = createTestRealm(
      '<style>@namespace svg url("http://www.w3.org/2000/svg"); @font-face { font-family: test; src: url(test.woff) } @page :first { margin: 1px } @keyframes fade { from { opacity: 0 } to { opacity: 1 } } @supports (display: grid) { main { display: grid } } @container (width > 1px) { main { color: red } } @scope (.card) { main { color: blue } } @layer reset { main { margin: 0 } } @layer theme, components;</style>',
    );

    expect(() => {
      evaluate(engine, realm, fixture("uses-typed-css-rules.js"));
    }).not.toThrow();
  });

  it("replaces constructable stylesheet rules", () => {
    const { engine, realm } = createTestRealm("");

    expect(() => {
      evaluate(
        engine,
        realm,
        fixture("uses-constructable-stylesheet-replacement.js"),
      );
    }).not.toThrow();
  });

  it("validates constructable stylesheet options in core", () => {
    const { engine, realm } = createTestRealm("");

    expect(() => {
      evaluate(
        engine,
        realm,
        fixture("validates-constructable-stylesheet-options.js"),
      );
    }).not.toThrow();
  });

  it("constructs independent custom element registries", () => {
    const { engine, realm } = createTestRealm("");

    expect(() => {
      evaluate(engine, realm, fixture("constructs-independent-registries.js"));
    }).not.toThrow();
  });

  it("gets a custom element name by constructor", () => {
    const { engine, realm } = createTestRealm("");

    expect(() => {
      evaluate(engine, realm, fixture("gets-custom-element-name.js"));
    }).not.toThrow();
  });

  it("resolves whenDefined with the registered constructor", () => {
    const { engine, realm } = createTestRealm("");

    expect(() => {
      evaluate(engine, realm, fixture("resolves-when-defined.js"));
    }).not.toThrow();
  });

  it("does not report a handled invalid-name whenDefined rejection", () => {
    const reported: EngineValue[] = [];
    const { engine, realm } = createTestRealm("", (value) => {
      reported.push(value);
    });

    expect(() => {
      evaluate(engine, realm, fixture("handles-invalid-when-defined.js"));
    }).not.toThrow();

    expect(reported).toEqual([]);
  });

  it("constructs a globally registered custom element directly", () => {
    const { engine, realm } = createTestRealm("");

    expect(() => {
      evaluate(engine, realm, fixture("constructs-global-custom-element.js"));
    }).not.toThrow();
  });

  it("constructs a customized built-in element directly", () => {
    const { engine, realm } = createTestRealm("");

    expect(() => {
      evaluate(
        engine,
        realm,
        fixture("constructs-customized-built-in-directly.js"),
      );
    }).not.toThrow();
  });

  it("creates a customized built-in element by local name and is value", () => {
    const { engine, realm } = createTestRealm("");

    expect(() => {
      evaluate(
        engine,
        realm,
        fixture("creates-customized-built-in-element.js"),
      );
    }).not.toThrow();
  });

  it("rejects direct construction of an HTML interface", () => {
    const { engine, realm } = createTestRealm("");

    expect(() => {
      evaluate(
        engine,
        realm,
        fixture("rejects-direct-html-interface-construction.js"),
      );
    }).not.toThrow();
  });

  it("validates the active HTML interface before reading the prototype", () => {
    const { engine, realm } = createTestRealm("");

    expect(() => {
      evaluate(
        engine,
        realm,
        fixture("validates-html-constructor-before-prototype.js"),
      );
    }).not.toThrow();
  });

  it("falls back to the active HTML interface prototype", () => {
    const { engine, realm } = createTestRealm("");

    expect(() => {
      evaluate(
        engine,
        realm,
        fixture("falls-back-to-html-interface-prototype.js"),
      );
    }).not.toThrow();
  });

  it("upgrades a parser-created customized built-in element", () => {
    const { engine, realm } = createTestRealm(
      '<button is="parser-button"></button>',
    );

    expect(() => {
      evaluate(
        engine,
        realm,
        fixture("upgrades-parser-customized-built-in.js"),
      );
    }).not.toThrow();
  });

  it("initializes a detached subtree with a scoped registry", () => {
    const { engine, realm } = createTestRealm("");

    expect(() => {
      evaluate(engine, realm, fixture("initializes-detached-subtree.js"));
    }).not.toThrow();
  });

  it("uses a scoped registry for element creation", () => {
    const { engine, realm } = createTestRealm("");

    expect(() => {
      evaluate(
        engine,
        realm,
        fixture("uses-scoped-registry-for-element-creation.js"),
      );
    }).not.toThrow();
  });

  it("exposes declarative shadow root registry selection", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(
      engine,
      realm,
      fixture("parses-declarative-shadow-root-registry.js"),
    );
  });

  it("upgrades a detached candidate with the document registry", () => {
    const { engine, realm } = createTestRealm("");

    expect(() => {
      evaluate(engine, realm, fixture("upgrades-detached-candidate.js"));
    }).not.toThrow();
  });

  it("applies the custom prototype when HTMLElement construction runs", () => {
    const { engine, realm } = createTestRealm("<x-timing></x-timing>");

    expect(() => {
      evaluate(engine, realm, fixture("applies-custom-prototype-at-super.js"));
    }).not.toThrow();
  });

  it("validates a custom element name before reading the prototype", () => {
    const { engine, realm } = createTestRealm("");

    expect(() => {
      evaluate(engine, realm, fixture("validates-name-before-prototype.js"));
    }).not.toThrow();
  });

  it("validates the extends option before reading the prototype", () => {
    const { engine, realm } = createTestRealm("");

    expect(() => {
      evaluate(engine, realm, fixture("validates-extends-before-prototype.js"));
    }).not.toThrow();
  });

  it("shares a document custom element registry across realms", () => {
    const document = new DOMParser().parseFromString(
      "<body></body>",
      "text/html",
    );
    const engine = new Engine262Adapter();
    const firstRealm = engine.createRealm();
    const firstBinding = new DOMRealmBinding(engine, firstRealm, document);
    firstBinding.expose("testDocument", document);

    expect(() => {
      evaluate(engine, firstRealm, fixture("defines-shared-custom-element.js"));
    }).not.toThrow();

    const secondRealm = engine.createRealm();
    const secondBinding = new DOMRealmBinding(engine, secondRealm, document);
    secondBinding.expose("testDocument", document);
    expect(() => {
      evaluate(
        engine,
        secondRealm,
        fixture("creates-shared-custom-element.js"),
      );
    }).not.toThrow();

    expect(
      document.querySelector("x-shared")?.getAttribute("constructed"),
    ).toBe("yes");
    expect(
      document
        .querySelector("x-shared")
        ?.getAttribute("connected-in-first-realm"),
    ).toBe("yes");
  });

  it("connects custom element reactions", () => {
    const { engine, realm } = createTestRealm("<section></section>");

    expect(() => {
      evaluate(engine, realm, fixture("connects-custom-element-reactions.js"));
    }).not.toThrow();
  });

  it("attaches ElementInternals in the engine realm", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(engine, realm, fixture("attaches-element-internals.js"));
  });

  it("clicks HTML elements in the engine realm", () => {
    const { engine, realm } = createTestRealm("<button></button>");

    evaluate(engine, realm, fixture("clicks-html-elements.js"));
  });

  it("associates form-associated custom elements", () => {
    const { engine, realm } = createTestRealm(`
      <form id="form"><fieldset id="fieldset">
        <x-control id="inside" name="control"></x-control>
      </fieldset></form>
      <x-control id="external" name="group" form="form"></x-control>
    `);

    evaluate(engine, realm, fixture("associates-form-custom-elements.js"));
  });

  it("invokes attributeChangedCallback for observed attributes", () => {
    const { engine, realm } = createTestRealm("");

    expect(() => {
      evaluate(engine, realm, fixture("invokes-attribute-changed-callback.js"));
    }).not.toThrow();
  });

  it("binds reflected HTML attributes to core element properties", () => {
    const { engine, realm } = createTestRealm("");

    expect(() => {
      evaluate(engine, realm, fixture("binds-reflected-html-attributes.js"));
    }).not.toThrow();
  });

  it("queues existing observed attributes while upgrading", () => {
    const { engine, realm } = createTestRealm(
      '<x-upgrade-observed data-first="one" data-second="two"></x-upgrade-observed>',
    );

    expect(() => {
      evaluate(engine, realm, fixture("upgrades-observed-attributes.js"));
    }).not.toThrow();
  });

  it("preserves exceptions raised while reading custom element callbacks", () => {
    const { engine, realm } = createTestRealm("");

    expect(() => {
      evaluate(
        engine,
        realm,
        fixture("preserves-custom-callback-exception.js"),
      );
    }).not.toThrow();
  });

  it("converts custom element registry failures to realm DOMExceptions", () => {
    const { engine, realm } = createTestRealm("");

    expect(() => {
      evaluate(engine, realm, fixture("converts-custom-registry-failures.js"));
    }).not.toThrow();
  });

  it("reports event listener exceptions and continues dispatch", () => {
    const reported: EngineValue[] = [];
    const { document, engine, realm } = createTestRealm(
      "<main></main>",
      (value) => reported.push(value),
    );

    evaluate(
      engine,
      realm,
      `
        globalThis.listenerFailure = {};
        testDocument.addEventListener("failure", () => {
          throw listenerFailure;
        });
        testDocument.addEventListener("failure", () => {
          testDocument.body.setAttribute("data-after-listener", "yes");
        });
        testDocument.dispatchEvent(new Event("failure"));
      `,
    );
    const failure = engine.get(
      realm,
      engine.globalObject(realm),
      "listenerFailure",
    );

    expect(failure.type).toBe("normal");
    expect(reported).toHaveLength(1);
    if (failure.type === "normal") {
      expect(reported[0]).toBe(failure.value);
    }
    expect(document.body?.getAttribute("data-after-listener")).toBe("yes");
  });

  it("constructs PromiseRejectionEvent with Promise and reason identity", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(
      engine,
      realm,
      `
        const promise = Promise.resolve("value");
        const reason = {};
        const event = new PromiseRejectionEvent("unhandledrejection", {
          cancelable: true,
          promise,
          reason,
        });
        if (
          !(event instanceof PromiseRejectionEvent) ||
          !(event instanceof Event) ||
          event.type !== "unhandledrejection" ||
          event.cancelable !== true ||
          event.promise !== promise ||
          event.reason !== reason
        ) {
          throw new Error("PromiseRejectionEvent identity changed");
        }
        for (const init of [undefined, {}, { promise: {} }]) {
          let caught;
          try {
            new PromiseRejectionEvent("invalid", init);
          } catch (error) {
            caught = error;
          }
          if (!(caught instanceof TypeError)) {
            throw new Error("invalid PromiseRejectionEvent init was accepted");
          }
        }
      `,
    );
  });

  it("supports EventListener objects and reads handleEvent when invoked", () => {
    const reported: EngineValue[] = [];
    const { engine, realm } = createTestRealm("", (value) => {
      reported.push(value);
    });

    evaluate(
      engine,
      realm,
      `
        globalThis.handleEventFailure = {};
        let getterCalls = 0;
        let objectCalls = 0;
        let laterCalls = 0;
        const listener = {
          get handleEvent() {
            getterCalls += 1;
            if (getterCalls === 1) throw handleEventFailure;
            return function (event) {
              if (this !== listener || event.type !== "object-listener") {
                throw new Error("EventListener object invocation is invalid");
              }
              objectCalls += 1;
            };
          },
        };
        testDocument.addEventListener("object-listener", listener);
        testDocument.addEventListener("object-listener", listener);
        testDocument.addEventListener("object-listener", () => {
          laterCalls += 1;
        });
        testDocument.dispatchEvent(new Event("object-listener"));
        testDocument.dispatchEvent(new Event("object-listener"));
        testDocument.removeEventListener("object-listener", listener);
        testDocument.dispatchEvent(new Event("object-listener"));
        if (
          getterCalls !== 2 ||
          objectCalls !== 1 ||
          laterCalls !== 3
        ) {
          throw new Error("EventListener object identity is invalid");
        }
      `,
    );
    const failure = engine.get(
      realm,
      engine.globalObject(realm),
      "handleEventFailure",
    );

    expect(failure.type).toBe("normal");
    expect(reported).toHaveLength(1);
    if (failure.type === "normal") {
      expect(reported[0]).toBe(failure.value);
    }
  });

  it("reports page listener exceptions during host dispatch", () => {
    const reported: EngineValue[] = [];
    const { document, engine, realm } = createTestRealm("", (value) => {
      reported.push(value);
    });

    evaluate(
      engine,
      realm,
      `
        globalThis.hostDispatchFailure = {};
        testDocument.addEventListener("host-dispatch", () => {
          throw hostDispatchFailure;
        });
        testDocument.addEventListener("host-dispatch", () => {
          testDocument.body.setAttribute("data-host-dispatch", "continued");
        });
      `,
    );
    document.dispatchEvent(new Event("host-dispatch"));
    const failure = engine.get(
      realm,
      engine.globalObject(realm),
      "hostDispatchFailure",
    );

    expect(failure.type).toBe("normal");
    expect(reported).toHaveLength(1);
    if (failure.type === "normal") {
      expect(reported[0]).toBe(failure.value);
    }
    expect(document.body?.getAttribute("data-host-dispatch")).toBe("continued");
  });

  it("exposes Event composedPath in the engine realm", () => {
    const { engine, realm } = createTestRealm("<main><button></button></main>");

    evaluate(
      engine,
      realm,
      `
        const main = testDocument.querySelector("main");
        const button = testDocument.querySelector("button");
        const event = new Event("path", { bubbles: true });
        if (event.composedPath.length !== 0 || event.composedPath().length !== 0) {
          throw new Error("composedPath initial state is invalid");
        }
        button.addEventListener("path", () => {
          const path = event.composedPath();
          if (
            !(path instanceof Array) ||
            path[0] !== button ||
            path[1] !== main ||
            path[path.length - 1] !== testDocument
          ) {
            throw new Error("composedPath result is invalid");
          }
        });
        button.dispatchEvent(event);
        if (event.composedPath().length !== 0) {
          throw new Error("composedPath retained the dispatched path");
        }
        let caught;
        try {
          Event.prototype.composedPath.call({});
        } catch (error) {
          caught = error;
        }
        if (!(caught instanceof TypeError)) {
          throw new Error("composedPath accepted an invalid receiver");
        }
      `,
    );
  });

  it("separates custom element construction and reaction failures", () => {
    const reported: EngineValue[] = [];
    const { document, engine, realm } = createTestRealm("", (value) => {
      reported.push(value);
    });

    expect(() => {
      evaluate(engine, realm, fixture("separates-custom-element-failures.js"));
    }).not.toThrow();
    const constructorFailure = engine.get(
      realm,
      engine.globalObject(realm),
      "constructorFailure",
    );
    const reactionFailure = engine.get(
      realm,
      engine.globalObject(realm),
      "reactionFailure",
    );

    expect(constructorFailure.type).toBe("normal");
    expect(reactionFailure.type).toBe("normal");
    expect(reported).toHaveLength(2);
    if (constructorFailure.type === "normal") {
      expect(reported[0]).toBe(constructorFailure.value);
    }
    if (reactionFailure.type === "normal") {
      expect(reported[1]).toBe(reactionFailure.value);
    }
    expect(document.body?.getAttribute("data-after-reaction")).toBe(
      "continued",
    );
  });

  it("connects slot assignment", () => {
    const { engine, realm } = createTestRealm("<div></div><p></p>");

    evaluate(engine, realm, fixture("connects-slot-assignment.js"));
  });

  it("connects manual slot assignment", () => {
    const { engine, realm } = createTestRealm("<div><p></p></div>");

    evaluate(engine, realm, fixture("connects-manual-slot-assignment.js"));
  });

  it("connects ShadowRoot tree operations", () => {
    const { engine, realm } = createTestRealm("<div><p></p></div>");

    evaluate(engine, realm, fixture("connects-shadow-root.js"));
  });

  it("exposes and clones a clonable ShadowRoot", () => {
    const { engine, realm } = createTestRealm("<div></div>");

    evaluate(engine, realm, fixture("clones-clonable-shadow-root.js"));
  });

  it("exposes shadow root HTML serialization", () => {
    const { engine, realm } = createTestRealm("<div></div>");

    evaluate(engine, realm, fixture("serializes-shadow-roots.js"));
  });

  it("connects MutationObserver to domain tree mutations", () => {
    const { engine, realm } = createTestRealm(`
      <div><section><span></span></section><main></main></div>
    `);

    evaluate(engine, realm, fixture("connects-mutation-observer.js"));
  });

  it("converts invalid MutationObserver options to a realm TypeError", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(
      engine,
      realm,
      `
        const observer = new MutationObserver(() => {});
        let caught;
        try {
          observer.observe(testDocument.body, {});
        } catch (error) {
          caught = error;
        }
        if (!(caught instanceof TypeError)) {
          throw new Error("invalid observer options were not a TypeError");
        }
      `,
    );
  });

  it("reports MutationObserver exceptions and continues notification", async () => {
    const reported: EngineValue[] = [];
    const { document, engine, realm } = createTestRealm("", (value) => {
      reported.push(value);
    });

    evaluate(
      engine,
      realm,
      `
        globalThis.observerFailure = {};
        const first = new MutationObserver(() => {
          throw observerFailure;
        });
        const second = new MutationObserver(() => {
          testDocument.body.setAttribute("data-observer", "continued");
        });
        first.observe(testDocument.body, { childList: true });
        second.observe(testDocument.body, { childList: true });
        testDocument.body.append(testDocument.createElement("p"));
      `,
    );
    await Promise.resolve();
    const failure = engine.get(
      realm,
      engine.globalObject(realm),
      "observerFailure",
    );

    expect(failure.type).toBe("normal");
    expect(reported).toHaveLength(1);
    if (failure.type === "normal") {
      expect(reported[0]).toBe(failure.value);
    }
    expect(document.body?.getAttribute("data-observer")).toBe("continued");
  });

  it.each([
    "button",
    "fieldset",
    "input",
    "object",
    "output",
    "select",
    "textarea",
  ])("exposes the live form owner of <%s>", (tag) => {
    const control = tag === "input" ? "<input>" : `<${tag}></${tag}>`;
    const { engine, realm } = createTestRealm(
      `<form id="first"></form><form id="second"></form>${control}`,
    );
    evaluate(engine, realm, fixture("form-owner.js"));
  });

  it("updates a button form owner after an atomic move", () => {
    const { engine, realm } = createTestRealm(`
      <form id="form1"></form>
      <button form="form1"></button>
    `);

    evaluate(
      engine,
      realm,
      fixture("updates-button-form-owner-after-atomic-move.js"),
    );
  });

  it("exposes live HTML table collections", () => {
    const { engine, realm } = createTestRealm(`
      <div><a class="text"></a></div>
      <b class="text"></b>
      <table>
        <caption class="text"></caption>
        <tbody><tr><td class="text"></td></tr></tbody>
      </table>
    `);

    evaluate(engine, realm, fixture("exposes-live-html-table-collections.js"));
  });

  it("connects HTMLTableElement.deleteRow to the domain implementation", () => {
    const { engine, realm } = createTestRealm(`
      <table>
        <thead><tr><td>head</td></tr></thead>
        <tbody><tr><td class="text1">body</td></tr></tbody>
      </table>
    `);

    evaluate(engine, realm, fixture("supports-html-table-delete-row.js"));
  });

  it("exposes live Document named properties", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(engine, realm, fixture("exposes-document-named-properties.js"));
  });

  it("connects the Document body setter", () => {
    const { engine, realm } = createTestRealm("<main></main>");

    evaluate(engine, realm, fixture("connects-document-body-setter.js"));
  });

  it("exposes the legacy SVG document rootElement", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(engine, realm, fixture("exposes-document-root-element.js"));
  });

  it("exposes live document element collections", () => {
    const { engine, realm } = createTestRealm(`
      <form id="form"></form><img><a href=""></a><script></script><embed>
    `);

    evaluate(engine, realm, fixture("exposes-document-collections.js"));
  });

  it("exposes every HTML element interface in the engine realm", () => {
    const concreteInterfaces = Object.values(HTML).filter(
      isConcreteHTMLElementInterface,
    );
    expect(new Set(htmlElementInterfaceConstructors)).toEqual(
      new Set(concreteInterfaces),
    );

    const { engine, realm } = createTestRealm("");

    evaluate(engine, realm, fixture("exposes-all-html-element-interfaces.js"));
  });

  it("exposes HTMLDocument as the Document constructor alias", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(engine, realm, fixture("exposes-html-document-alias.js"));
  });

  it("converts DOM operation failures into realm DOMExceptions", () => {
    const { engine, realm } = createTestRealm('<main id="target"></main>');

    evaluate(
      engine,
      realm,
      fixture("converts-dom-operation-failures-into-realm-domexceptions.js"),
    );
  });

  it("exposes DOM platform objects with realm interface identity", () => {
    const { document, engine, realm } = createTestRealm(
      '<main id="target"></main>',
    );

    evaluate(
      engine,
      realm,
      fixture("exposes-dom-platform-objects-with-realm-interface-identity.js"),
    );

    const target = document.getElementById("target");
    expect(target?.getAttribute("data-runtime")).toBe("palim");
    expect(target?.querySelector("span")?.textContent).toBe("connected");
  });

  it("defines interface members and conversions in the engine realm", () => {
    const { document, engine, realm } = createTestRealm(
      '<main id="target"></main>',
    );

    evaluate(
      engine,
      realm,
      fixture(
        "defines-interface-members-and-conversions-in-the-engine-realm.js",
      ),
    );

    expect(document.getElementById("target")?.getAttribute("data-number")).toBe(
      "12",
    );
  });

  it("binds CharacterData operations in the engine realm", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(
      engine,
      realm,
      fixture("binds-characterdata-operations-in-the-engine-realm.js"),
    );
  });

  it("binds Node relationship and cloning methods in the engine realm", () => {
    const { engine, realm } = createTestRealm(
      "<main><span>one</span><span>two</span></main>",
    );

    evaluate(
      engine,
      realm,
      fixture(
        "binds-node-relationship-and-cloning-methods-in-the-engine-realm.js",
      ),
    );
  });

  it("binds implemented Node attributes in the engine realm", () => {
    const { engine, realm } = createTestRealm(
      "<main><span></span><b></b></main>",
    );

    evaluate(
      engine,
      realm,
      fixture("binds-implemented-node-attributes-in-the-engine-realm.js"),
    );
  });

  it("exposes the Readability DOM APIs in the engine realm", () => {
    const { document, engine, realm } = createTestRealm(
      '<title>Initial title</title><main data-value="old"></main>text<aside data-value="new"></aside>',
    );

    evaluate(
      engine,
      realm,
      fixture("exposes-the-readability-dom-apis-in-the-engine-realm.js"),
    );

    expect(document.title).toBe("Updated title");
    expect(document.querySelector("main")?.getAttribute("style")).toBe("");
  });

  it("reflects HTMLElement.title in the engine realm", () => {
    const { document, engine, realm } = createTestRealm(
      '<main title="before"></main><aside></aside>',
    );

    evaluate(
      engine,
      realm,
      fixture("reflects-html-element-title-in-the-engine-realm.js"),
    );

    expect(document.querySelector("main")?.getAttribute("title")).toBe("7");
  });

  it("connects global attribute reflection in the engine realm", () => {
    const { document, engine, realm } = createTestRealm(
      '<html dir="LTR"><body><main lang="en" hidden="UNTIL-FOUND"></main><a href="/"></a><span spellcheck="FaLsE"></span></body></html>',
    );

    evaluate(engine, realm, fixture("connects-global-attribute-reflection.js"));

    const main = document.querySelector("main");
    expect(main?.getAttribute("lang")).toBe("ja");
    expect(main?.getAttribute("translate")).toBe("no");
    expect(main?.getAttribute("hidden")).toBeNull();
  });

  it("binds HTMLElement.innerText in the engine realm", () => {
    const { document, engine, realm } = createTestRealm(
      '<main id="target">before <span>child</span></main>',
    );

    evaluate(
      engine,
      realm,
      fixture("binds-html-element-innertext-in-the-engine-realm.js"),
    );

    expect(document.getElementById("target")?.innerHTML).toBe("after<br>line");
  });

  it("exposes HTMLElement focus members in the engine realm", () => {
    const { document, engine, realm } = createTestRealm(
      '<main id="target"></main>',
    );
    const target = document.getElementById("target");
    const events: string[] = [];
    target?.addEventListener("focus", () => events.push("focus"));
    target?.addEventListener("blur", () => events.push("blur"));

    evaluate(
      engine,
      realm,
      fixture("exposes-html-element-focus-members-in-the-engine-realm.js"),
    );

    expect(target?.hasAttribute("autofocus")).toBe(false);
    expect(target?.getAttribute("tabindex")).toBe("4");
    expect(events).toEqual(["focus", "blur"]);
  });

  it("exposes markup getters and setters in the engine realm", () => {
    const { document, engine, realm } = createTestRealm(
      '<main><p id="first">old</p><p id="second">old</p></main>',
    );

    evaluate(
      engine,
      realm,
      fixture("exposes-markup-getters-and-setters-in-the-engine-realm.js"),
    );

    expect(document.querySelector("main")?.innerHTML).toBe(
      '<b>before</b><span id="target"><i>first</i><i>last</i></span><b>after</b>',
    );
  });

  it("exposes Sanitizer and connects it to HTML parsing", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(
      engine,
      realm,
      fixture("exposes-sanitizer-in-the-engine-realm.js"),
    );
  });

  it("exposes HTML streaming in the engine realm", () => {
    const { document, engine, realm } = createTestRealm(
      "<main><i>old</i></main>",
    );

    evaluate(
      engine,
      realm,
      fixture("exposes-html-streaming-in-the-engine-realm.js"),
    );

    expect(document.querySelector("main")?.innerHTML).toBe(
      "<span>A&lt;B</span>",
    );
  });

  it("appends page writes to the active document parser input", () => {
    const { document, engine, realm } = createTestRealm("<p>old</p>");

    evaluate(
      engine,
      realm,
      fixture("writes-document-one-character-at-a-time.js"),
    );

    expect(document.doctype?.name).toBe("html");
    expect(document.doctype?.publicId).toBe("identifier");
    expect(document.doctype?.systemId).toBe("system");
    expect(document.childNodes.item(1)?.nodeValue).toBe("note");
    expect(document.querySelector("main")?.textContent).toBe("A&B");
    expect(document.querySelector("svg")?.textContent).toBe("C");
  });

  it("exposes live DOMTokenList objects in the engine realm", () => {
    const { document, engine, realm } = createTestRealm(
      '<span class="   a  a b "></span>',
    );

    evaluate(
      engine,
      realm,
      fixture("exposes-live-domtokenlist-objects-in-the-engine-realm.js"),
    );

    expect(document.querySelector("span")?.getAttribute("class")).toBe(
      "assigned",
    );
  });

  it("exposes token list attributes on their element interfaces", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(
      engine,
      realm,
      fixture("exposes-token-list-attributes-on-their-element-interfaces.js"),
    );
  });

  it("exposes traversal interfaces and filters in the engine realm", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(
      engine,
      realm,
      fixture(
        "exposes-traversal-interfaces-and-filters-in-the-engine-realm.js",
      ),
    );
  });

  it("preserves traversal callback completions and state", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(
      engine,
      realm,
      `
        const root = testDocument.createElement("main");
        root.append(
          testDocument.createElement("a"),
          testDocument.createElement("b"),
          testDocument.createElement("c"),
        );
        const thrownValues = [
          {},
          Symbol("failure"),
          1n,
          false,
          0,
          "",
          undefined,
          null,
        ];
        for (const thrownValue of thrownValues) {
          let shouldThrow = true;
          const iterator = testDocument.createNodeIterator(
            root,
            NodeFilter.SHOW_ALL,
            () => {
              if (shouldThrow) {
                throw thrownValue;
              }
              return NodeFilter.FILTER_ACCEPT;
            },
          );
          let caught = "not thrown";
          try {
            iterator.nextNode();
          } catch (error) {
            caught = error;
          }
          if (!Object.is(caught, thrownValue)) {
            throw new Error("traversal throw identity changed");
          }
          if (iterator.referenceNode !== root ||
              !iterator.pointerBeforeReferenceNode) {
            throw new Error("failed traversal changed iterator state");
          }
          shouldThrow = false;
          if (iterator.nextNode() !== root) {
            throw new Error("iterator did not recover after failure");
          }
        }

        const getterFailure = {};
        const filter = {};
        Object.defineProperty(filter, "acceptNode", {
          configurable: true,
          get() { throw getterFailure; },
        });
        const walker = testDocument.createTreeWalker(
          root,
          NodeFilter.SHOW_ALL,
          filter,
        );
        let getterCaught;
        try {
          walker.nextNode();
        } catch (error) {
          getterCaught = error;
        }
        if (getterCaught !== getterFailure || walker.currentNode !== root) {
          throw new Error("acceptNode getter failure was not preserved");
        }
        Object.defineProperty(filter, "acceptNode", {
          value: () => NodeFilter.FILTER_ACCEPT,
        });
        if (walker.nextNode() !== root.firstChild) {
          throw new Error("TreeWalker did not recover after getter failure");
        }

        const conversionFailure = {};
        let failConversion = true;
        const converting = testDocument.createNodeIterator(
          root,
          NodeFilter.SHOW_ALL,
          () => failConversion
            ? { valueOf() { throw conversionFailure; } }
            : NodeFilter.FILTER_ACCEPT,
        );
        let conversionCaught;
        try {
          converting.nextNode();
        } catch (error) {
          conversionCaught = error;
        }
        if (conversionCaught !== conversionFailure) {
          throw new Error("filter result conversion changed the exception");
        }
        failConversion = false;
        if (converting.nextNode() !== root) {
          throw new Error("iterator did not recover after conversion failure");
        }
        for (const unconvertible of [Symbol("result"), 1n]) {
          const invalidResult = testDocument.createNodeIterator(
            root,
            NodeFilter.SHOW_ALL,
            () => unconvertible,
          );
          let typeError;
          try {
            invalidResult.nextNode();
          } catch (error) {
            typeError = error;
          }
          if (!(typeError instanceof TypeError) ||
              invalidResult.referenceNode !== root ||
              !invalidResult.pointerBeforeReferenceNode) {
            throw new Error("invalid filter result was not rejected safely");
          }
        }

        const mutationFailure = {};
        const removed = root.children[1];
        let failAfterMutation = true;
        const mutating = testDocument.createNodeIterator(
          root,
          NodeFilter.SHOW_ELEMENT,
          (node) => {
            if (node === removed && failAfterMutation) {
              removed.remove();
              throw mutationFailure;
            }
            return NodeFilter.FILTER_ACCEPT;
          },
        );
        if (mutating.nextNode() !== root ||
            mutating.nextNode() !== root.firstChild) {
          throw new Error("iterator setup failed");
        }
        let mutationCaught;
        try {
          mutating.nextNode();
        } catch (error) {
          mutationCaught = error;
        }
        if (mutationCaught !== mutationFailure ||
            mutating.referenceNode !== root.firstChild) {
          throw new Error("mutation failure changed iterator state");
        }
        failAfterMutation = false;
        if (mutating.nextNode() !== root.lastChild) {
          throw new Error("iterator did not recover after mutation failure");
        }
      `,
    );
  });

  it("exposes getElementsByTagName collections in the engine realm", () => {
    const { document, engine, realm } = createTestRealm(
      '<meta name="first"><main><meta name="second"></main>',
    );

    evaluate(
      engine,
      realm,
      fixture(
        "exposes-getelementsbytagname-collections-in-the-engine-realm.js",
      ),
    );

    expect(document.getElementsByTagName("meta").length).toBe(3);
  });

  it("binds ID and class lookup boundaries in the engine realm", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(engine, realm, fixture("binds-id-and-class-lookup-boundaries.js"));
  });

  it("exposes live getElementsByName NodeLists in the engine realm", () => {
    const { engine, realm } = createTestRealm(
      '<main><p name="target"></p><svg name="target"></svg></main>',
    );

    evaluate(
      engine,
      realm,
      fixture(
        "exposes-live-getelementsbyname-nodelists-in-the-engine-realm.js",
      ),
    );
  });

  it("binds DocumentFragment selector methods", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(
      engine,
      realm,
      fixture("binds-documentfragment-selector-methods.js"),
    );
  });

  it("binds DOMImplementation.hasFeature", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(engine, realm, fixture("binds-domimplementation-hasfeature.js"));
  });

  it("treats an undefined createHTMLDocument title as omitted", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(
      engine,
      realm,
      fixture("converts-createhtmldocument-optional-title.js"),
    );
  });

  it("binds document import, adoption, and fragment ID lookup", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(
      engine,
      realm,
      fixture("binds-document-import-adoption-and-fragment-id-lookup.js"),
    );
  });

  it("binds Range and StaticRange constructors", () => {
    const { engine, realm } = createTestRealm("<main>text</main>");

    evaluate(
      engine,
      realm,
      fixture("binds-range-and-staticrange-constructors.js"),
    );
  });

  it("binds Range content and point operations", () => {
    const { engine, realm } = createTestRealm(
      "<main><p>one<b>two</b>three</p></main>",
    );

    evaluate(
      engine,
      realm,
      fixture("binds-range-content-and-point-operations.js"),
    );
  });

  it("exposes live indexed and named HTMLCollection properties", () => {
    const { engine, realm } = createTestRealm(
      '<main><span id="first" name="alpha"></span><span id="first" name="beta"></span></main>',
    );

    evaluate(
      engine,
      realm,
      fixture("exposes-live-indexed-and-named-htmlcollection-properties.js"),
    );
  });

  it("exposes DOMStringMap and NamedNodeMap named properties", () => {
    const { document, engine, realm } = createTestRealm(
      '<main id="target" class="initial" data-user-id="42"></main>',
    );

    evaluate(
      engine,
      realm,
      fixture("exposes-domstringmap-and-namednodemap-named-properties.js"),
    );

    expect(
      document.getElementById("target")?.getAttribute("data-user-id"),
    ).toBeNull();
  });

  it("binds NamedNodeMap mutation methods", () => {
    const { engine, realm } = createTestRealm("<main></main>");

    evaluate(engine, realm, fixture("binds-namednodemap-mutation-methods.js"));
  });

  it("binds the NamedNodeMap iterator", () => {
    const { engine, realm } = createTestRealm(
      '<main id="target" class="value"></main>',
    );

    evaluate(engine, realm, fixture("binds-namednodemap-iterator.js"));
  });

  it("binds live NodeList iterable methods", () => {
    const { engine, realm } = createTestRealm(
      '<main><b id="first"></b></main>',
    );

    evaluate(engine, realm, fixture("binds-live-nodelist-iterable-methods.js"));
  });

  it("filters and deduplicates NamedNodeMap supported property names", () => {
    const { engine, realm } = createTestRealm("<main></main>");

    evaluate(
      engine,
      realm,
      fixture(
        "filters-and-deduplicates-namednodemap-supported-property-names.js",
      ),
    );
  });

  it("binds namespace-aware attribute methods", () => {
    const { engine, realm } = createTestRealm("<main></main>");

    evaluate(
      engine,
      realm,
      fixture("binds-namespace-aware-attribute-methods.js"),
    );
  });

  it("binds non-namespaced attribute methods", () => {
    const { engine, realm } = createTestRealm("<main></main>");

    evaluate(
      engine,
      realm,
      fixture("binds-non-namespaced-attribute-methods.js"),
    );
  });

  it("binds Element matching and adjacent insertion methods", () => {
    const { document, engine, realm } = createTestRealm(
      '<main><section id="target"></section></main>',
    );

    evaluate(
      engine,
      realm,
      fixture("binds-element-matching-and-adjacent-insertion-methods.js"),
    );

    expect(document.querySelector("before")?.nextSibling?.textContent).toBe(
      "content",
    );
  });

  it("binds ParentNode and ChildNode mutation methods", () => {
    const { document, engine, realm } = createTestRealm(
      "<main><a></a><b></b><c></c></main>",
    );

    evaluate(
      engine,
      realm,
      fixture("binds-parentnode-and-childnode-mutation-methods.js"),
    );

    expect(document.querySelector("main")?.textContent).toBe("replacement");
  });

  it("binds Node replacement, namespace lookup, and legacy constants", () => {
    const { document, engine, realm } = createTestRealm(
      "<main><first></first><second></second></main>",
    );

    evaluate(
      engine,
      realm,
      fixture(
        "binds-node-replacement-namespace-lookup-and-legacy-constants.js",
      ),
    );

    expect(document.querySelector("main")?.firstChild?.nodeName).toBe("SECOND");
  });

  it("exposes HTML hyperlink URL attributes in the engine realm", () => {
    const { engine, realm } = createTestRealm(
      '<base href="https://example.test/base/"><a id="target"></a><area id="area">',
    );

    evaluate(
      engine,
      realm,
      fixture(
        "exposes-htmlanchorelement-url-attributes-in-the-engine-realm.js",
      ),
    );
  });

  it("creates namespaced elements in the engine realm", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(
      engine,
      realm,
      fixture("creates-namespaced-elements-in-the-engine-realm.js"),
    );
  });

  it("exposes constructed Document metadata and children", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(
      engine,
      realm,
      fixture("exposes-constructed-document-metadata-and-children.js"),
    );
  });

  it("parses HTML and XML through DOMParser in the engine realm", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(
      engine,
      realm,
      fixture("parses-html-and-xml-through-domparser-in-the-engine-realm.js"),
    );
  });

  it("invokes engine event callbacks synchronously and supports reentry", () => {
    const { document, engine, realm } = createTestRealm(
      '<button id="target"></button>',
    );

    evaluate(
      engine,
      realm,
      fixture(
        "invokes-engine-event-callbacks-synchronously-and-supports-reentry.js",
      ),
    );

    expect(document.getElementById("target")?.getAttribute("data-calls")).toBe(
      "2",
    );
  });

  it("supports once event listeners and immediate propagation stopping", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(
      engine,
      realm,
      fixture(
        "supports-once-event-listeners-and-immediate-propagation-stopping.js",
      ),
    );
  });

  it("supports passive event listeners", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(engine, realm, fixture("supports-passive-event-listeners.js"));
  });

  it("supports abort signals for event listeners", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(
      engine,
      realm,
      fixture("supports-abort-signals-for-event-listeners.js"),
    );
  });

  it("exposes event constructor state and custom event detail", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(
      engine,
      realm,
      fixture("exposes-event-constructor-state-and-custom-event-detail.js"),
    );
  });

  it("exposes MouseEvent constructor state and legacy initialization", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(
      engine,
      realm,
      fixture("exposes-mouse-event-constructor-and-legacy-initializer.js"),
    );
  });

  it("supports Document.createEvent and legacy event initialization", () => {
    const { engine, realm } = createTestRealm("");

    evaluate(
      engine,
      realm,
      fixture("supports-document-createevent-and-legacy-initialization.js"),
    );
  });

  it("keeps a platform object wrapper in its first associated realm", () => {
    const document = new DOMParser().parseFromString(
      '<main id="target"></main>',
      "text/html",
    );
    const engine = new Engine262Adapter();
    const firstRealm = engine.createRealm();
    const secondRealm = engine.createRealm();
    const firstBinding = new DOMRealmBinding(engine, firstRealm);
    const secondBinding = new DOMRealmBinding(engine, secondRealm);
    firstBinding.expose("testDocument", document);
    secondBinding.expose("testDocument", document);

    evaluate(
      engine,
      firstRealm,
      fixture("keeps-platform-object-wrapper-in-associated-realm-1.js"),
    );
    evaluate(
      engine,
      secondRealm,
      fixture("keeps-platform-object-wrapper-in-associated-realm-2.js"),
    );

    expect(document.getElementById("second")?.localName).toBe("main");
  });

  it("preserves node creation realms across factories and adoption", () => {
    const firstDocument = new DOMParser().parseFromString(
      "<main><span id=never-wrapped></span></main>",
      "text/html",
    );
    const secondDocument = new DOMParser().parseFromString("", "text/html");
    const engine = new Engine262Adapter();
    const firstRealm = engine.createRealm();
    const secondRealm = engine.createRealm();
    const firstBinding = new DOMRealmBinding(engine, firstRealm, firstDocument);
    const secondBinding = new DOMRealmBinding(
      engine,
      secondRealm,
      secondDocument,
    );
    firstBinding.expose("testDocument", firstDocument);
    secondBinding.expose("testDocument", secondDocument);
    secondBinding.expose("otherDocument", firstDocument);

    const crossRealmNode = firstDocument.createElement("span");
    const adoptedContainer = firstDocument.createElement("div");
    const neverWrappedNode = firstDocument.getElementById("never-wrapped");
    if (neverWrappedNode === null) {
      throw new Error("missing never-wrapped node fixture");
    }
    secondDocument.adoptNode(neverWrappedNode);
    secondBinding.expose("crossRealmNode", crossRealmNode);
    secondBinding.expose("adoptedContainer", adoptedContainer);
    secondBinding.expose("neverWrappedNode", neverWrappedNode);

    for (const name of ["Comment", "HTMLElement"] as const) {
      copyRealmGlobal(engine, firstRealm, secondRealm, name, `first${name}`);
    }

    evaluate(
      engine,
      secondRealm,
      fixture("preserves-node-creation-realms-across-adoption.js"),
    );
  });
});
