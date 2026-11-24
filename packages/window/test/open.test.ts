import { CSSImportRule } from "@palim/core";
import { createWindowExtension } from "@palim/polyfills";
import { describe, expect, it, vi } from "vitest";

import type { Resource, ResourceLoader } from "../src/index.js";
import {
  Element,
  HTMLIFrameElement,
  HTMLLinkElement,
  HTMLStyleElement,
  open,
  WindowDocumentLoader,
} from "../src/index.js";
import { assertElement } from "./helper/assertions.js";

function cssResource(source: string, url?: string): Resource {
  return {
    body: Uint8Array.from(source, (character) => character.charCodeAt(0)),
    mimeType: "text/css",
    ...(url === undefined ? {} : { url }),
  };
}

async function openWithResourceLoader(
  html: string,
  resourceLoader: ResourceLoader,
): Promise<WindowDocumentLoader> {
  const loader = new WindowDocumentLoader({
    resourceLoader,
    url: "https://example.test/",
  });
  await loader.loadHTML(html, null);
  return loader;
}

describe("open", () => {
  it("fires load after a style element is connected", async () => {
    const context = await open({ html: "<body></body>" });
    const style = context.window.document.createElement("style");
    assertElement(style, HTMLStyleElement);
    style.textContent = "main { color: green }";
    const loaded = new Promise<void>((resolve) => {
      style.addEventListener(
        "load",
        () => {
          resolve();
        },
        { once: true },
      );
    });

    const body = context.window.document.body;
    if (body === null) {
      throw new TypeError("Missing body fixture");
    }
    body.append(style);
    expect(style.isConnected).toBe(true);
    await loaded;
  });

  it("loads imported style sheets before firing style load", async () => {
    const loadedURLs: string[] = [];
    const context = await openWithResourceLoader(
      '<style>@import url("https://example.test/import.css") layer(theme) screen;</style>',
      {
        load(url) {
          loadedURLs.push(url.href);
          return Promise.resolve(
            cssResource("main { color: green }", url.href),
          );
        },
      },
    );
    const style = context.window.document.querySelector("style");
    assertElement(style, HTMLStyleElement);

    expect(loadedURLs).toEqual(["https://example.test/import.css"]);
    expect(style.sheet?.cssRules.length).toBe(1);
    expect(style.sheet?.cssRules.item(0)?.type).toBe(3);
  });

  it("waits for nested imported style sheets", async () => {
    const loadedURLs: string[] = [];
    const context = await openWithResourceLoader("<body></body>", {
      load(url) {
        loadedURLs.push(url.href);
        return Promise.resolve(
          cssResource(
            url.href.endsWith("/first.css")
              ? '@import "second.css"; main { color: green }'
              : url.href.endsWith("/second.css")
                ? '@import "first.css"; aside { color: blue }'
                : "section { color: red }",
            url.href,
          ),
        );
      },
    });
    const style = context.window.document.createElement("style");
    assertElement(style, HTMLStyleElement);
    style.textContent = [
      '@import "https://example.test/first.css";',
      '@import "https://example.test/third.css";',
    ].join("");
    let synchronous = true;
    const loaded = new Promise<void>((resolve) => {
      style.addEventListener("load", () => {
        expect(synchronous).toBe(false);
        resolve();
      });
    });
    context.window.document.body?.append(style);
    synchronous = false;
    await loaded;

    expect(loadedURLs).toEqual([
      "https://example.test/first.css",
      "https://example.test/third.css",
      "https://example.test/second.css",
    ]);
  });

  it("fires style error when an import fails", async () => {
    const context = await openWithResourceLoader("<body></body>", {
      load() {
        return Promise.reject(new Error("offline"));
      },
    });
    const style = context.window.document.createElement("style");
    assertElement(style, HTMLStyleElement);
    style.textContent = '@import "https://example.test/failure.css";';
    const failed = new Promise<void>((resolve) => {
      style.addEventListener(
        "error",
        () => {
          resolve();
        },
        { once: true },
      );
    });
    context.window.document.body?.append(style);

    await failed;
  });

  it("fires link load after a style sheet resource loads", async () => {
    const loadedURLs: string[] = [];
    const context = await openWithResourceLoader("<body></body>", {
      load(url) {
        loadedURLs.push(url.href);
        return Promise.resolve(
          cssResource("html { background: green }", url.href),
        );
      },
    });
    const link = context.window.document.createElement("link");
    assertElement(link, HTMLLinkElement);
    link.rel = "stylesheet";
    link.href = "https://example.test/main.css";
    let synchronous = true;
    const loaded = new Promise<void>((resolve) => {
      link.addEventListener("load", () => {
        expect(synchronous).toBe(false);
        resolve();
      });
    });

    context.window.document.head?.append(link);
    synchronous = false;
    await loaded;

    expect(loadedURLs).toEqual(["https://example.test/main.css"]);
    const root = context.window.document.documentElement;
    assertElement(root, Element);
    expect(link.sheet).toBe(context.window.document.styleSheets.item(0));
    expect(link.sheet?.ownerNode).toBe(link);
    expect(link.sheet?.ownerRule).toBeNull();
    expect(link.sheet?.href).toBe("https://example.test/main.css");
    expect(link.sheet?.type).toBe("text/css");
    expect(link.sheet?.disabled).toBe(false);
    expect(
      context.window
        .getComputedStyle(root)
        .getPropertyValue("background-color"),
    ).toBe("rgb(0, 128, 0)");

    const sheet = link.sheet;
    if (sheet === null) {
      throw new Error("The linked style sheet was not associated");
    }
    sheet.disabled = true;
    expect(
      context.window
        .getComputedStyle(root)
        .getPropertyValue("background-color"),
    ).toBe("rgba(0, 0, 0, 0)");
    sheet.disabled = false;
    expect(
      context.window
        .getComputedStyle(root)
        .getPropertyValue("background-color"),
    ).toBe("rgb(0, 128, 0)");

    link.disabled = true;
    expect(link.sheet).toBeNull();
    expect(sheet.ownerNode).toBeNull();
    expect(sheet.disabled).toBe(false);
    expect(context.window.document.styleSheets.length).toBe(0);
    expect(
      context.window
        .getComputedStyle(root)
        .getPropertyValue("background-color"),
    ).toBe("rgba(0, 0, 0, 0)");

    link.disabled = false;
    await new Promise<void>((resolve) => {
      link.addEventListener(
        "load",
        () => {
          resolve();
        },
        { once: true },
      );
    });
    expect(link.sheet).not.toBe(sheet);
    expect(link.sheet?.disabled).toBe(false);
    expect(loadedURLs).toEqual([
      "https://example.test/main.css",
      "https://example.test/main.css",
    ]);
  });

  it("loads link style sheet imports before firing load", async () => {
    const loadedURLs: string[] = [];
    const context = await openWithResourceLoader("<body></body>", {
      load(url) {
        loadedURLs.push(url.href);
        const source = url.href.endsWith("main.css")
          ? '@import "nested.css";'
          : "html { background: green }";
        return Promise.resolve(cssResource(source, url.href));
      },
    });
    const link = context.window.document.createElement("link");
    assertElement(link, HTMLLinkElement);
    link.rel = "stylesheet";
    link.href = "https://example.test/main.css";
    const loaded = new Promise<void>((resolve) => {
      link.addEventListener(
        "load",
        () => {
          resolve();
        },
        { once: true },
      );
    });

    context.window.document.head?.append(link);
    await loaded;

    expect(loadedURLs).toEqual([
      "https://example.test/main.css",
      "https://example.test/nested.css",
    ]);
    const importRule = link.sheet?.cssRules.item(0);
    expect(importRule?.cssText).toBe('@import url("nested.css");');
    expect("styleSheet" in (importRule ?? {})).toBe(true);
    if (importRule instanceof CSSImportRule) {
      const importedSheet = importRule.styleSheet;
      expect(importRule.styleSheet).toBe(importedSheet);
      expect(importedSheet.ownerRule).toBe(importRule);
      expect(importedSheet.parentStyleSheet).toBe(link.sheet);
      expect(importedSheet.media).toBe(importRule.media);
      expect(importedSheet.constructed).toBe(false);
      expect(importedSheet.href).toBe("https://example.test/nested.css");
    }
  });

  it("applies a cross-origin sheet but blocks rule access", async () => {
    const context = await openWithResourceLoader("<body></body>", {
      load(url) {
        return Promise.resolve(
          cssResource("html { background: green }", url.href),
        );
      },
    });
    const link = context.window.document.createElement("link");
    assertElement(link, HTMLLinkElement);
    link.rel = "stylesheet";
    link.href = "https://cross-origin.test/main.css";
    const loaded = new Promise<void>((resolve) => {
      link.addEventListener(
        "load",
        () => {
          resolve();
        },
        { once: true },
      );
    });

    context.window.document.head?.append(link);
    await loaded;

    const root = context.window.document.documentElement;
    assertElement(root, Element);
    expect(
      context.window
        .getComputedStyle(root)
        .getPropertyValue("background-color"),
    ).toBe("rgb(0, 128, 0)");
    expect(() => link.sheet?.cssRules).toThrow(
      expect.objectContaining({ name: "SecurityError" }),
    );
  });

  it("keeps an unselected alternate link sheet disabled", async () => {
    const context = await openWithResourceLoader("<body></body>", {
      load(url) {
        return Promise.resolve(
          cssResource("html { background: green }", url.href),
        );
      },
    });
    const link = context.window.document.createElement("link");
    assertElement(link, HTMLLinkElement);
    link.rel = "alternate stylesheet";
    link.title = "alternate";
    link.href = "https://example.test/alternate.css";
    const loaded = new Promise<void>((resolve) => {
      link.addEventListener(
        "load",
        () => {
          resolve();
        },
        { once: true },
      );
    });

    context.window.document.head?.append(link);
    await loaded;

    const root = context.window.document.documentElement;
    assertElement(root, Element);
    expect(link.sheet?.disabled).toBe(true);
    expect(
      context.window
        .getComputedStyle(root)
        .getPropertyValue("background-color"),
    ).toBe("rgba(0, 0, 0, 0)");
  });

  it("fires link error when a style sheet resource fails", async () => {
    const context = await openWithResourceLoader("<body></body>", {
      load() {
        return Promise.reject(new Error("offline"));
      },
    });
    const link = context.window.document.createElement("link");
    assertElement(link, HTMLLinkElement);
    link.rel = "stylesheet";
    link.href = "https://example.test/failure.css";
    const failed = new Promise<void>((resolve) => {
      link.addEventListener(
        "error",
        () => {
          resolve();
        },
        { once: true },
      );
    });

    context.window.document.head?.append(link);

    await failed;
  });

  it("fires link error for a non-CSS response", async () => {
    const context = await openWithResourceLoader("<body></body>", {
      load(url) {
        return Promise.resolve({
          body: Uint8Array.from("html { color: red }", (character) =>
            character.charCodeAt(0),
          ),
          url: url.href,
          mimeType: "text/html",
        });
      },
    });
    const link = context.window.document.createElement("link");
    assertElement(link, HTMLLinkElement);
    link.rel = "stylesheet";
    link.href = "https://example.test/not-css";
    const failed = new Promise<void>((resolve) => {
      link.addEventListener(
        "error",
        () => {
          resolve();
        },
        { once: true },
      );
    });

    context.window.document.head?.append(link);
    await failed;

    expect(link.sheet).toBeNull();
  });

  it("ignores a link result after the element is disconnected", async () => {
    const completions: ((resource: Resource) => void)[] = [];
    const context = await openWithResourceLoader("<body></body>", {
      load() {
        return new Promise<Resource>((resolve) => completions.push(resolve));
      },
    });
    const link = context.window.document.createElement("link");
    assertElement(link, HTMLLinkElement);
    link.rel = "stylesheet";
    link.href = "https://example.test/main.css";
    const events: string[] = [];
    link.addEventListener("load", () => events.push("load"));
    link.addEventListener("error", () => events.push("error"));

    context.window.document.head?.append(link);
    link.remove();
    completions[0]?.(cssResource(""));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(events).toEqual([]);
  });

  it("only fires for the latest link href", async () => {
    const completions = new Map<string, (resource: Resource) => void>();
    const context = await openWithResourceLoader("<body></body>", {
      load(url) {
        return new Promise<Resource>((resolve) => {
          completions.set(url.href, resolve);
        });
      },
    });
    const link = context.window.document.createElement("link");
    assertElement(link, HTMLLinkElement);
    link.rel = "stylesheet";
    link.href = "https://example.test/first.css";
    const events: string[] = [];
    const loaded = new Promise<void>((resolve) => {
      link.addEventListener("load", () => {
        events.push("load");
        resolve();
      });
    });
    context.window.document.head?.append(link);
    link.href = "https://example.test/second.css";

    completions.get("https://example.test/first.css")?.(cssResource(""));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(events).toEqual([]);

    completions.get("https://example.test/second.css")?.(cssResource(""));
    await loaded;
    expect(events).toEqual(["load"]);
  });

  it("ignores an import result after the style is disconnected", async () => {
    let complete: ((resource: Resource) => void) | undefined;
    const context = await openWithResourceLoader("<body></body>", {
      load() {
        return new Promise<Resource>((resolve) => {
          complete = resolve;
        });
      },
    });
    const style = context.window.document.createElement("style");
    assertElement(style, HTMLStyleElement);
    style.textContent = '@import "https://example.test/pending.css";';
    const events: string[] = [];
    const reloaded = new Promise<void>((resolve) => {
      style.addEventListener("load", () => {
        events.push("load");
        resolve();
      });
    });
    style.addEventListener("error", () => events.push("error"));
    context.window.document.body?.append(style);
    style.remove();
    complete?.(cssResource(""));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(events).toEqual([]);

    context.window.document.body?.append(style);
    complete?.(cssResource(""));
    await reloaded;
    expect(events).toEqual(["load"]);
  });

  it("ignores an older import after style text changes", async () => {
    const completions = new Map<string, (resource: Resource) => void>();
    const context = await openWithResourceLoader("<body></body>", {
      load(url) {
        return new Promise<Resource>((resolve) => {
          completions.set(url.href, resolve);
        });
      },
    });
    const style = context.window.document.createElement("style");
    assertElement(style, HTMLStyleElement);
    const events: string[] = [];
    const loaded = new Promise<void>((resolve) => {
      style.addEventListener("load", () => {
        events.push("load");
        resolve();
      });
    });
    style.textContent = '@import "https://example.test/first.css";';
    context.window.document.body?.append(style);
    style.textContent = '@import "https://example.test/second.css";';

    completions.get("https://example.test/first.css")?.(cssResource(""));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(events).toEqual([]);

    completions.get("https://example.test/second.css")?.(cssResource(""));
    await loaded;
    expect(events).toEqual(["load"]);
  });

  it("provides element geometry without scripting", async () => {
    const context = await open({
      html: [
        '<main style="width: 120px; height: 20px"></main>',
        "<iframe srcdoc=\"<p style='width:40px;height:10px'>child</p>\"></iframe>",
      ].join(""),
    });
    const main = context.window.document.querySelector("main");
    const iframe = context.window.document.querySelector("iframe");
    assertElement(main, Element);
    assertElement(iframe, HTMLIFrameElement);
    const child = iframe.contentDocument?.querySelector("p") ?? null;
    assertElement(child, Element);

    expect(main.getBoundingClientRect().width).toBe(120);
    expect(child.getBoundingClientRect().width).toBe(40);
  });

  it("keeps scripting disabled when the option is omitted", async () => {
    const context = await open({
      html: [
        "<body><script>",
        'document.body.setAttribute("data-executed", "yes");',
        "</script><noscript><p>fallback</p></noscript></body>",
      ].join(""),
    });

    expect(
      context.window.document.body?.getAttribute("data-executed"),
    ).toBeNull();
    expect(
      context.window.document.querySelector("noscript p")?.textContent,
    ).toBe("fallback");
  });

  it("parses declarative shadow roots in an HTML document", async () => {
    const context = await open({
      html: [
        "<main>",
        '<template shadowrootmode="open"><span>shadow</span></template>',
        "</main>",
      ].join(""),
    });
    const host = context.window.document.querySelector("main");

    expect(host?.querySelector("template")).toBeNull();
    expect(host?.shadowRoot?.innerHTML).toBe("<span>shadow</span>");
  });

  it("parses host document writes without executing scripts", async () => {
    const context = await open({ html: "<p>old</p>" });
    const loaded = new Promise<void>((resolve) => {
      context.window.addEventListener(
        "load",
        () => {
          resolve();
        },
        { once: true },
      );
    });

    context.window.document.open();
    context.window.document.write(
      [
        "<main>new<script>",
        'document.body.dataset.ran = "yes"',
        "</script></main>",
        "<section>",
        '<template shadowrootmode="open"><b>shadow</b></template>',
        "</section>",
      ].join(""),
    );
    context.window.document.close();
    await loaded;

    expect(context.window.document.querySelector("main")?.textContent).toBe(
      'newdocument.body.dataset.ran = "yes"',
    );
    expect(context.window.document.body?.getAttribute("data-ran")).toBeNull();
    expect(
      context.window.document.querySelector("section")?.shadowRoot?.innerHTML,
    ).toBe("<b>shadow</b>");
  });

  it("does not fetch script resources when scripting is disabled", async () => {
    const fetchMock = vi.fn((_input: string | URL) =>
      Promise.resolve(
        new Response('<body><script src="script.js"></script></body>', {
          headers: { "content-type": "text/html" },
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    try {
      await open("https://example.test/");
      expect(fetchMock.mock.calls.map(([input]) => input.toString())).toEqual([
        "https://example.test/",
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps scripting disabled in child iframe documents", async () => {
    const context = await open({
      html: [
        '<iframe srcdoc="<body><script>',
        "document.body.setAttribute('data-executed', 'yes');",
        '</script></body>"></iframe>',
      ].join(""),
    });
    const iframe = context.window.document.querySelector("iframe");
    assertElement(iframe, HTMLIFrameElement);

    expect(
      iframe.contentDocument?.body?.getAttribute("data-executed"),
    ).toBeNull();
  });

  it("rejects scripting before loading input", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    try {
      await expect(
        open("https://example.test/", { scripting: "enabled" }),
      ).rejects.toThrow(TypeError);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("rejects a non-empty extension list when scripting is disabled", async () => {
    const install = vi.fn();
    const extension = createWindowExtension(install);

    await expect(
      open({ html: "<body></body>" }, { extensions: [extension] }),
    ).rejects.toThrow("Window extensions require scripting to be enabled");
    expect(install).not.toHaveBeenCalled();
  });

  it("allows an empty extension list when scripting is disabled", async () => {
    const context = await open(
      { html: "<body><p>loaded</p></body>" },
      { extensions: [] },
    );

    expect(context.window.document.querySelector("p")?.textContent).toBe(
      "loaded",
    );
  });

  it("creates a child Window and document for a connected iframe", async () => {
    const context = await open({
      html: [
        '<iframe id="outer" ',
        "srcdoc=\"<iframe id='inner' srcdoc='<p>deep</p>'></iframe>\">",
        "</iframe>",
      ].join(""),
      baseURL: "https://example.test/path/page.html",
    });
    const outer = context.window.document.querySelector("#outer");

    assertElement(outer, HTMLIFrameElement);
    expect(outer.contentWindow).not.toBeNull();
    expect(outer.contentDocument?.URL).toBe("about:srcdoc");
    expect(outer.contentDocument?.baseURI).toBe(
      "https://example.test/path/page.html",
    );
    expect(outer.contentWindow?.parent).toBe(context.window);
    expect(outer.contentWindow?.top).toBe(context.window);
    expect(outer.contentWindow?.frameElement).toBe(outer);

    const inner = outer.contentDocument?.querySelector("#inner");
    assertElement(inner, HTMLIFrameElement);
    expect(inner.contentDocument?.body?.textContent).toBe("deep");
    expect(inner.contentWindow?.parent).toBe(outer.contentWindow);
    expect(inner.contentWindow?.top).toBe(context.window);
    expect(inner.contentWindow?.frameElement).toBe(inner);
  });

  it("disconnects an iframe when its shadow host is removed", async () => {
    const context = await open({ html: "<main></main>" });
    const host = context.window.document.createElement("div");
    const shadowRoot = host.attachShadow({ mode: "closed" });
    const iframe = context.window.document.createElement("iframe");
    assertElement(iframe, HTMLIFrameElement);
    iframe.srcdoc = "<p>child</p>";
    const loaded = new Promise<void>((resolve) => {
      iframe.addEventListener(
        "load",
        () => {
          resolve();
        },
        { once: true },
      );
    });
    shadowRoot.append(iframe);

    context.window.document.body?.append(host);
    await loaded;

    expect(iframe.contentDocument?.body?.textContent).toBe("child");
    host.remove();
    expect(iframe.contentWindow).toBeNull();
    expect(iframe.contentDocument).toBeNull();
  });

  it("loads nested initial about:blank with a snapshot base URL", async () => {
    const context = await open({
      html: "<main></main>",
      baseURL: "https://example.test/initial/",
    });
    const container = context.window.document.createElement("iframe");
    assertElement(container, HTMLIFrameElement);
    const containerLoad = new Promise<void>((resolve) => {
      container.addEventListener(
        "load",
        () => {
          resolve();
        },
        { once: true },
      );
    });
    container.src = "about:blank";
    context.window.document.body?.append(container);
    await containerLoad;

    const containerDocument = container.contentDocument;
    if (containerDocument === null) {
      throw new TypeError("Expected a container document");
    }
    const child = containerDocument.createElement("iframe");
    assertElement(child, HTMLIFrameElement);
    const childLoad = new Promise<void>((resolve) => {
      child.addEventListener(
        "load",
        () => {
          resolve();
        },
        { once: true },
      );
    });
    child.src = "about:blank";
    containerDocument.body?.append(child);
    await childLoad;

    const childDocument = child.contentDocument;
    if (childDocument === null) {
      throw new TypeError("Expected a child document");
    }
    expect(childDocument.baseURI).toBe("https://example.test/initial/");

    const containerBase = containerDocument.createElement("base");
    containerBase.setAttribute("href", "https://example.test/changed/");
    containerDocument.head?.append(containerBase);
    expect(containerDocument.baseURI).toBe("https://example.test/changed/");

    const childBase = childDocument.createElement("base");
    childBase.setAttribute("href", "https://example.test/forced/");
    childDocument.head?.append(childBase);
    childBase.remove();
    expect(childDocument.baseURI).toBe("https://example.test/initial/");
  });

  it("loads an iframe src as a child document before open resolves", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response("<main id=child>loaded</main>", {
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    try {
      const context = await open({
        html: '<iframe src="child.html"></iframe>',
        baseURL: "https://example.test/path/page.html",
      });
      const iframe = context.window.document.querySelector("iframe");

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledWith(
        "https://example.test/path/child.html",
      );
      assertElement(iframe, HTMLIFrameElement);
      expect(iframe.contentDocument?.querySelector("#child")?.textContent).toBe(
        "loaded",
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each([
    { contentType: "image/bmp", source: "bitmap", root: "html" },
    { contentType: "text/plain", source: "plain text", root: "html" },
    {
      contentType: "application/xml",
      source: "<root>xml</root>",
      root: "root",
    },
  ])(
    "uses the iframe response MIME type for $contentType documents",
    async ({ contentType, source, root }) => {
      const fetchMock = vi.fn(() =>
        Promise.resolve(
          new Response(source, {
            headers: { "content-type": `${contentType}; charset=utf-8` },
          }),
        ),
      );
      vi.stubGlobal("fetch", fetchMock);

      try {
        const context = await open({
          html: '<iframe src="child"></iframe>',
          baseURL: "https://example.test/parent",
        });
        const iframe = context.window.document.querySelector("iframe");
        assertElement(iframe, HTMLIFrameElement);

        expect(iframe.contentDocument?.contentType).toBe(contentType);
        expect(iframe.contentDocument?.documentElement?.localName).toBe(root);
        expect(iframe.contentDocument?.defaultView).toBe(iframe.contentWindow);
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );

  it("uses the data URL MIME type for an iframe document", async () => {
    const context = await open({
      html: [
        '<iframe src="data:text/html;charset=utf-8,',
        encodeURIComponent("<!doctype html><p>content</p>"),
        '"></iframe>',
      ].join(""),
    });
    const iframe = context.window.document.querySelector("iframe");
    assertElement(iframe, HTMLIFrameElement);

    expect(iframe.contentDocument?.contentType).toBe("text/html");
    expect(iframe.contentDocument?.querySelector("p")?.textContent).toBe(
      "content",
    );
  });

  it("navigates when srcdoc changes and detaches on removal", async () => {
    const context = await open({ html: "<main></main>" });
    const iframe = context.window.document.createElement("iframe");
    assertElement(iframe, HTMLIFrameElement);
    iframe.srcdoc = "<p>first</p>";
    const firstLoad = new Promise<void>((resolve) => {
      iframe.addEventListener(
        "load",
        () => {
          resolve();
        },
        { once: true },
      );
    });
    context.window.document.body?.append(iframe);
    await firstLoad;
    expect(iframe.contentDocument?.body?.textContent).toBe("first");

    const childDocument = iframe.contentDocument;
    const secondLoad = new Promise<void>((resolve) => {
      iframe.addEventListener(
        "load",
        () => {
          resolve();
        },
        { once: true },
      );
    });
    iframe.srcdoc = "<p>second</p>";
    await secondLoad;
    expect(iframe.contentDocument).toBe(childDocument);
    expect(iframe.contentDocument?.body?.textContent).toBe("second");

    iframe.remove();
    expect(iframe.contentWindow).toBeNull();
    expect(iframe.contentDocument).toBeNull();
    expect(childDocument?.defaultView).toBeNull();
  });

  it("prefers srcdoc and navigates src changes", async () => {
    const fetchMock = vi.fn((input: string | URL) =>
      Promise.resolve(
        new Response(`<p>${input.toString()}</p>`, {
          headers: { "content-type": "text/html" },
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    try {
      const context = await open({
        html: "<main></main>",
        baseURL: "https://example.test/path/page.html",
      });
      const iframe = context.window.document.createElement("iframe");
      assertElement(iframe, HTMLIFrameElement);
      iframe.src = "first.html";
      iframe.srcdoc = "<p>inline</p>";
      const inlineLoad = new Promise<void>((resolve) => {
        iframe.addEventListener(
          "load",
          () => {
            resolve();
          },
          { once: true },
        );
      });
      context.window.document.body?.append(iframe);
      await inlineLoad;
      expect(fetchMock).not.toHaveBeenCalled();
      expect(iframe.contentDocument?.body?.textContent).toBe("inline");

      const firstSourceLoad = new Promise<void>((resolve) => {
        iframe.addEventListener(
          "load",
          () => {
            resolve();
          },
          { once: true },
        );
      });
      iframe.removeAttribute("srcdoc");
      await firstSourceLoad;
      expect(iframe.contentDocument?.body?.textContent).toBe(
        "https://example.test/path/first.html",
      );

      const secondSourceLoad = new Promise<void>((resolve) => {
        iframe.addEventListener(
          "load",
          () => {
            resolve();
          },
          { once: true },
        );
      });
      iframe.src = "second.html";
      await secondSourceLoad;
      expect(iframe.contentDocument?.body?.textContent).toBe(
        "https://example.test/path/second.html",
      );

      const thirdSourceLoad = new Promise<void>((resolve) => {
        iframe.addEventListener(
          "load",
          () => {
            resolve();
          },
          { once: true },
        );
      });
      const sourceAttribute = iframe.getAttributeNode("src");
      if (sourceAttribute === null) {
        throw new TypeError("Expected a src attribute");
      }
      sourceAttribute.value = "third.html";
      await thirdSourceLoad;
      expect(iframe.contentDocument?.body?.textContent).toBe(
        "https://example.test/path/third.html",
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("does not navigate an iframe to an ancestor document URL", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response('<iframe src="page.html#child"></iframe>', {
          headers: { "content-type": "text/html" },
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    try {
      const context = await open("https://example.test/path/page.html#top");
      const iframe = context.window.document.querySelector("iframe");

      expect(fetchMock).toHaveBeenCalledTimes(1);
      assertElement(iframe, HTMLIFrameElement);
      expect(iframe.contentDocument?.URL).toBe("about:blank");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("checks every ancestor document before iframe navigation", async () => {
    const fetchMock = vi.fn((input: string | URL) => {
      const url = input.toString();
      return Promise.resolve(
        new Response(
          url.endsWith("/a.html")
            ? '<iframe src="b.html"></iframe>'
            : '<iframe src="a.html#nested"></iframe>',
          { headers: { "content-type": "text/html" } },
        ),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      const context = await open("https://example.test/path/a.html");
      const outer = context.window.document.querySelector("iframe");
      assertElement(outer, HTMLIFrameElement);
      const inner = outer.contentDocument?.querySelector("iframe");

      expect(fetchMock.mock.calls.map(([input]) => input.toString())).toEqual([
        "https://example.test/path/a.html",
        "https://example.test/path/b.html",
      ]);
      assertElement(inner, HTMLIFrameElement);
      expect(inner.contentDocument?.URL).toBe("about:blank");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
