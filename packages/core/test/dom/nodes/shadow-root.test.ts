import { describe, expect, it } from "vitest";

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
});
