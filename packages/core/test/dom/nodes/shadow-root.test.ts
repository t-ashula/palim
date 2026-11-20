import { describe, expect, it } from "vitest";

import {
  CustomElementRegistry,
  customElementRegistryForNode,
  customElementRegistryStateForNode,
  setDocumentCustomElementRegistry,
} from "../../../src/dom/custom-elements.js";
import { parseHTML } from "../../helper/dom.js";
import { Document, Element, ShadowRoot } from "../../public-test-api.js";

describe("ShadowRoot", () => {
  it("supports atomic moves within and across a shadow tree", () => {
    const document = parseHTML();
    const host = document.createElement("div");
    const lightChild = document.createElement("p");
    document.body?.append(host);
    host.append(lightChild);
    const shadowRoot = host.attachShadow({ mode: "open" });
    const destination = document.createElement("section");
    const first = document.createElement("span");
    shadowRoot.append(destination, first);

    destination.moveBefore(lightChild, null);
    shadowRoot.moveBefore(first, destination);

    expect(shadowRoot).toBeInstanceOf(ShadowRoot);
    expect(shadowRoot.firstChild).toBe(first);
    expect(destination.firstChild).toBe(lightChild);
    expect(lightChild.getRootNode()).toBe(shadowRoot);
    expect(lightChild.getRootNode({ composed: true })).toBe(document);
    expect(lightChild.isConnected).toBe(true);
  });

  it("does not expose a closed shadow root through its host", () => {
    const document = parseHTML();
    const host = document.createElement("div");
    const shadowRoot = host.attachShadow({ mode: "closed" });

    expect(shadowRoot.mode).toBe("closed");
    expect(shadowRoot.host).toBe(host);
    expect(host.shadowRoot).toBeNull();
  });

  it("clones a declarative shadow root marked as clonable", () => {
    const document = Document.parseHTMLUnsafe(
      '<div><template shadowrootmode="open" shadowrootclonable><span></span></template></div>',
    );
    const host = document.querySelector("div");
    if (host === null) {
      throw new Error("missing shadow host");
    }

    const clone = host.cloneNode(true);
    if (!(clone instanceof Element)) {
      throw new Error("shadow host clone is not an Element");
    }

    expect(host.shadowRoot?.clonable).toBe(true);
    expect(clone).not.toBe(host);
    expect(clone.shadowRoot?.clonable).toBe(true);
    expect(clone.shadowRoot?.firstElementChild?.localName).toBe("span");
  });

  it("preserves serializable state from parsing through cloning", () => {
    const document = Document.parseHTMLUnsafe(
      '<div><template shadowrootmode="open" shadowrootserializable shadowrootclonable><span></span></template></div>',
    );
    const host = document.querySelector("div");
    if (host === null) {
      throw new Error("missing shadow host");
    }
    const clone = host.cloneNode(true);
    if (!(clone instanceof Element)) {
      throw new Error("shadow host clone is not an Element");
    }

    expect(host.shadowRoot?.serializable).toBe(true);
    expect(clone.shadowRoot?.serializable).toBe(true);
    expect(clone.getHTML({ serializableShadowRoots: true })).toBe(
      '<template shadowrootmode="open" shadowrootserializable="" shadowrootclonable=""><span></span></template>',
    );
  });

  it("returns and clears a declarative shadow root on attachShadow", () => {
    const document = Document.parseHTMLUnsafe(
      '<div><template shadowrootmode="closed" shadowrootserializable><span></span></template></div>',
    );
    const host = document.querySelector("div");
    if (host === null) {
      throw new Error("missing shadow host");
    }

    const shadowRoot = host.attachShadow({ mode: "closed" });

    expect(shadowRoot.mode).toBe("closed");
    expect(shadowRoot.serializable).toBe(true);
    expect(shadowRoot.firstChild).toBeNull();
    expect(() => host.attachShadow({ mode: "closed" })).toThrow();
  });

  it("parses declarative manual slot assignment", () => {
    const document = Document.parseHTMLUnsafe(
      '<div><template shadowrootmode="open" shadowrootslotassignment="manual"><slot></slot></template></div>',
    );

    expect(document.querySelector("div")?.shadowRoot?.slotAssignment).toBe(
      "manual",
    );
  });

  it("sets a null registry on a declarative shadow root that requests one", () => {
    const document = Document.parseHTMLUnsafe(
      [
        '<div id="default"><template shadowrootmode="open" ',
        "shadowrootclonable></template></div>",
        '<div id="null"><template shadowrootmode="open" shadowrootclonable ',
        "shadowrootcustomelementregistry><span></span></template></div>",
      ].join(""),
    );
    const defaultRoot = document.querySelector("#default")?.shadowRoot;
    const nullRoot = document.querySelector("#null")?.shadowRoot;
    if (defaultRoot === null || defaultRoot === undefined || nullRoot == null) {
      throw new Error("missing declarative shadow root");
    }
    const nullRegistryChild = nullRoot.firstElementChild;
    if (nullRegistryChild === null) {
      throw new Error("missing null registry shadow child");
    }

    expect(customElementRegistryStateForNode(defaultRoot)).toBeUndefined();
    expect(customElementRegistryStateForNode(nullRoot)).toBeNull();
    expect(customElementRegistryForNode(nullRegistryChild)).toBeNull();
  });

  it("preserves declarative registry selection when adopting a clone", () => {
    const source = Document.parseHTMLUnsafe(
      [
        '<div id="default"><template shadowrootmode="open" ',
        "shadowrootclonable></template></div>",
        '<div id="null"><template shadowrootmode="open" shadowrootclonable ',
        "shadowrootcustomelementregistry></template></div>",
      ].join(""),
    );
    const defaultHost = source.querySelector("#default");
    const nullHost = source.querySelector("#null");
    if (defaultHost === null || nullHost === null) {
      throw new Error("missing source host");
    }
    const target = parseHTML();
    const targetRegistry = new CustomElementRegistry(false);
    setDocumentCustomElementRegistry(target, targetRegistry);
    const body = target.body;
    if (body === null) {
      throw new Error("missing target body");
    }

    body.append(defaultHost.cloneNode(true), nullHost.cloneNode(true));
    const defaultRoot = target.querySelector("#default")?.shadowRoot;
    const nullRoot = target.querySelector("#null")?.shadowRoot;
    if (defaultRoot == null || nullRoot == null) {
      throw new Error("missing adopted declarative shadow root");
    }

    expect(customElementRegistryForNode(defaultRoot)).toBe(targetRegistry);
    expect(customElementRegistryForNode(nullRoot)).toBeNull();
  });
});
