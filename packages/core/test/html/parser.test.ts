import { describe, expect, it } from "vitest";

import { customElementRegistryStateForNode } from "../../src/dom/custom-elements.js";
import { parseHTML } from "../helper/dom.js";

describe("HTML parser", () => {
  it("continues with siblings after a style raw text element", () => {
    const document = parseHTML(
      '<body><style>@import url(/dummy.css)</style><script id="script">document.x = 8</script><main id="following"></main></body>',
    );
    const style = document.querySelector("style");
    const script = document.querySelector("#script");
    const following = document.querySelector("#following");

    expect(document.body?.children.length).toBe(3);
    expect(style?.parentElement).toBe(document.body);
    expect(style?.nextElementSibling).toBe(script);
    expect(style?.textContent).toBe("@import url(/dummy.css)");
    expect(script?.textContent).toBe("document.x = 8");
    expect(script?.nextElementSibling).toBe(following);
  });

  it("uses a null registry for customelementregistry descendants", () => {
    const document = parseHTML(
      "<body><main customelementregistry><x-parent><x-child></x-child></x-parent></main></body>",
    );
    const main = document.querySelector("main");
    const parent = document.querySelector("x-parent");
    const child = document.querySelector("x-child");

    expect(main).not.toBeNull();
    expect(parent).not.toBeNull();
    expect(child).not.toBeNull();
    if (main === null || parent === null || child === null) {
      throw new Error("missing parsed elements");
    }
    expect(customElementRegistryStateForNode(main)).toBeNull();
    expect(customElementRegistryStateForNode(parent)).toBeNull();
    expect(customElementRegistryStateForNode(child)).toBeNull();
  });
});
