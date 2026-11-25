import { describe, expect, it } from "vitest";

import { customElementRegistryStateForNode } from "../../src/dom/custom-elements.js";
import { templateContents } from "../../src/dom/nodes.js";
import { parseHTMLIntoDocumentAsync } from "../../src/html/parser.js";
import { parseHTML, requireElement } from "../helper/dom.js";

describe("HTML parser", () => {
  it("foster parents elements and text into the moved table's template contents", async () => {
    const document = parseHTML();
    await parseHTMLIntoDocumentAsync(
      "<template id=target></template><table><script></script><b>x</b>text</table>",
      document,
      () => {
        const table = requireElement(document, "table");
        requireElement(document, "#target").appendChild(table);
      },
    );
    const template = requireElement(document, "#target");
    expect(templateContents(template)?.textContent).toBe("xtext");
    expect(templateContents(template)?.firstChild?.nodeName).toBe("B");
    expect(template.firstChild?.nodeName).toBe("TABLE");
  });

  it("drops foster-parented elements and text when the table is the document element", async () => {
    const document = parseHTML();
    const target = parseHTML();
    target.documentElement?.remove();
    await parseHTMLIntoDocumentAsync(
      "<table><script></script><b>x</b>text<tr><td>cell</td></tr></table>",
      document,
      () => {
        target.appendChild(requireElement(document, "table"));
      },
    );
    expect(target.childNodes.length).toBe(1);
    expect(target.documentElement?.localName).toBe("table");
    expect(target.documentElement?.textContent).toBe("cell");
  });

  it("foster parents elements and text before a table in an ordinary element", () => {
    const document = parseHTML("<main><table><b>x</b>text</table></main>");
    expect(document.querySelector("main")?.innerHTML).toBe(
      "<b>x</b>text<table></table>",
    );
  });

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
