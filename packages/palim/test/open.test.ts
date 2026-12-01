import { readFileSync } from "node:fs";

import { documentLayout } from "@palim/layout";
import { fetchPolyfill } from "@palim/polyfills";
import { HTMLIFrameElement, open } from "palim";
import { describe, expect, it, vi } from "vitest";

function fixture(name: string): string {
  return readFileSync(
    new URL(`./fixtures/open/${name}`, import.meta.url),
    "utf8",
  );
}

async function waitFor(predicate: () => boolean): Promise<void> {
  const deadline = Date.now() + 1_000;
  while (!predicate()) {
    if (Date.now() >= deadline) {
      throw new Error("Timed out waiting for result");
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

describe("open", () => {
  it("fires style load events after following scripts and before window load", async () => {
    const context = await open(
      {
        html: [
          "<script>globalThis.styleLoads = 0; globalThis.styleListenerLoads = 0;</script>",
          '<style id="first" onload="++globalThis.styleLoads"></style>',
          '<style id="second" onload="++globalThis.styleLoads">main { color: green }</style>',
          '<style id="third" onload="++globalThis.styleLoads">main { color: green }</style>',
          "<script>",
          "document.documentElement.setAttribute('data-style-loads-before', String(globalThis.styleLoads));",
          "for (const id of ['first', 'second', 'third']) {",
          "  const style = document.getElementById(id);",
          "  style.addEventListener('load', () => ++globalThis.styleListenerLoads);",
          "}",
          "document.documentElement.setAttribute('data-style-onload-type', typeof document.getElementById('first').onload);",
          "window.addEventListener('load', () => {",
          "  document.documentElement.setAttribute('data-style-loads-at-window-load', String(globalThis.styleLoads));",
          "  document.documentElement.setAttribute('data-style-listener-loads-at-window-load', String(globalThis.styleListenerLoads));",
          "});",
          "</script>",
        ].join(""),
      },
      { scripting: "enabled" },
    );
    const documentElement = context.window.document.documentElement;
    if (documentElement === null) {
      throw new TypeError("Missing document element");
    }

    expect(
      documentElement.getAttribute("data-style-listener-loads-at-window-load"),
    ).toBe("3");
    expect(documentElement.getAttribute("data-style-onload-type")).toBe(
      "function",
    );
    expect(documentElement.getAttribute("data-style-loads-before")).toBe("0");
    expect(
      documentElement.getAttribute("data-style-loads-at-window-load"),
    ).toBe("3");
  });

  it("fires assigned style load handlers after importing a data URL", async () => {
    const context = await open(
      {
        html: [
          "<script>",
          'window.onerror = function(message) { document.documentElement.setAttribute("data-style-error", message); return true; };',
          'const style = document.createElement("style");',
          'style.textContent = `@import "data:text/css," layer(foo) screen;`;',
          'style.onload = function(event) { document.documentElement.setAttribute("data-import", [this === style, event.target === style, event.type].join(",")); throw new TypeError("style handler failure"); };',
          'style.onerror = () => document.documentElement.setAttribute("data-import", "error");',
          'style.addEventListener("load", () => document.documentElement.setAttribute("data-style-listener", "load"));',
          "document.head.append(style);",
          "</script>",
        ].join(""),
      },
      { scripting: "enabled" },
    );

    expect(
      context.window.document.documentElement?.getAttribute("data-import"),
    ).toBe("true,true,load");
    expect(
      context.window.document.documentElement?.getAttribute(
        "data-style-listener",
      ),
    ).toBe("load");
    expect(
      context.window.document.documentElement?.getAttribute("data-style-error"),
    ).toBe("TypeError: style handler failure");
  });

  it("fires assigned link load handlers for a data URL style sheet", async () => {
    const context = await open(
      {
        html: [
          "<script>",
          'const link = document.createElement("link");',
          'link.rel = "stylesheet";',
          'link.href = "data:text/css,main%20%7B%20color%3A%20green%20%7D";',
          'document.documentElement.setAttribute("data-link-onload-type", typeof link.onload);',
          'link.onload = function(event) { document.documentElement.setAttribute("data-link-load", [this === link, event.target === link, event.type].join(",")); };',
          'link.onerror = () => document.documentElement.setAttribute("data-link-load", "error");',
          'link.addEventListener("load", () => document.documentElement.setAttribute("data-link-listener", "load"));',
          'link.addEventListener("error", () => document.documentElement.setAttribute("data-link-listener", "error"));',
          "document.head.append(link);",
          "</script>",
        ].join(""),
      },
      { scripting: "enabled" },
    );

    expect(
      context.window.document.documentElement?.getAttribute(
        "data-link-onload-type",
      ),
    ).toBe("object");
    expect(
      context.window.document.documentElement?.getAttribute(
        "data-link-listener",
      ),
    ).toBe("load");
    expect(
      context.window.document.documentElement?.getAttribute("data-link-load"),
    ).toBe("true,true,load");
  });

  it("rejects worker extensions when scripting is disabled", async () => {
    const extension = fetchPolyfill();

    await expect(
      open(
        { html: "<body></body>" },
        { workerExtensions: { dedicated: [extension] } },
      ),
    ).rejects.toThrow("Worker extensions require scripting to be enabled");
  });

  it("associates CSS layout with the active Document", async () => {
    const context = await open(
      { html: '<main style="width: 120px; height: 20px"></main>' },
      { viewport: { width: 640, height: 480 } },
    );
    const main = context.window.document.querySelector("main");
    if (main === null) {
      throw new TypeError("Missing main element");
    }
    const layout = documentLayout(context.window.document);

    expect(layout?.viewport).toEqual({ width: 640, height: 480 });
    expect(layout?.clientRects(main)[0]).toMatchObject({
      x: 0,
      y: 0,
      width: 120,
      height: 20,
    });

    main.setAttribute("style", "width: 140px; height: 30px");
    expect(layout?.clientRects(main)[0]).toMatchObject({
      width: 140,
      height: 30,
    });
  });

  it("provides CSS geometry while document scripts are running", async () => {
    const context = await open(
      {
        html: [
          '<main style="width: 120px; height: 20px"></main>',
          "<script>",
          "try {",
          "  document.body.setAttribute(",
          "    'data-width',",
          "    String(document.querySelector('main').getBoundingClientRect().width),",
          "  );",
          "} catch (error) {",
          "  document.body.setAttribute('data-error', error.name + ': ' + error.message);",
          "}",
          "</script>",
        ].join(""),
      },
      { scripting: "enabled" },
    );

    expect(context.window.document.body?.getAttribute("data-error")).toBeNull();
    expect(context.window.document.body?.getAttribute("data-width")).toBe(
      "120",
    );
  });

  it("exposes untransformed HTMLElement border box dimensions as integers", async () => {
    const context = await open(
      {
        html: `
          <main style="width: 120.75px; height: 20.75px; padding: 3px 5px; border: 2px solid;
                       transform: scale(2)"></main>
          <div hidden></div>
          <script>
            const readSize = (element) => [element.offsetWidth, element.offsetHeight].join("x");
            const main = document.querySelector("main");
            const detached = document.createElement("div");
            const inert = document.implementation.createHTMLDocument("").body;
            const hidden = document.querySelector("[hidden]");
            hidden.style.display = "none";
            document.body.dataset.sizes = [
              main, detached, inert, hidden
            ].map(readSize).join(",");
          </script>
        `,
      },
      { scripting: "enabled" },
    );
    expect(context.window.document.body?.getAttribute("data-sizes")).toBe(
      "135x31,0x0,0x0,0x0",
    );
  });

  it("opens supplied HTML with its base URL", async () => {
    const context = await open(
      {
        html: [
          "<body><script>",
          'document.body.setAttribute("data-opened", "yes");',
          "</script></body>",
        ].join(""),
        baseURL: "https://example.test/path/page.html",
      },
      { scripting: "enabled" },
    );

    expect(context.window.document.URL).toBe(
      "https://example.test/path/page.html",
    );
    expect(context.window.document.body?.getAttribute("data-opened")).toBe(
      "yes",
    );
  });

  it("loads the initial document and relative resources from a URL", async () => {
    const fetchMock = vi.fn((input: string | URL) => {
      const url = input.toString();
      return Promise.resolve(
        url.endsWith("/script.js")
          ? new Response(
              'document.body.setAttribute("data-external", "loaded");',
              { headers: { "content-type": "text/javascript; charset=utf-8" } },
            )
          : new Response('<body><script src="/script.js"></script></body>', {
              headers: { "content-type": "text/html; charset=utf-8" },
            }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      const context = await open("https://example.test/", {
        scripting: "enabled",
      });

      expect(fetchMock.mock.calls.map(([input]) => input.toString())).toEqual([
        "https://example.test/",
        "https://example.test/script.js",
      ]);
      expect(context.window.document.body?.getAttribute("data-external")).toBe(
        "loaded",
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("runs a classic Worker through the public open()", async () => {
    const fetchMock = vi.fn((input: string | URL) => {
      const url = input.toString();
      if (url !== "https://example.test/worker.js") {
        return Promise.reject(new TypeError(`Unexpected resource ${url}`));
      }
      return Promise.resolve(
        new Response(
          "postMessage({ value: 42, worker: self === globalThis });",
          {
            headers: { "content-type": "text/javascript; charset=utf-8" },
          },
        ),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      const context = await open(
        {
          html: `
            <body><script>
              const worker = new Worker("/worker.js");
              worker.onmessage = event => {
                document.body.setAttribute(
                  "data-worker",
                  String(event.data.worker && event.data.value === 42),
                );
              };
            </script></body>
          `,
          baseURL: "https://example.test/page.html",
        },
        { scripting: "enabled" },
      );
      await waitFor(
        () =>
          context.window.document.body?.getAttribute("data-worker") === "true",
      );

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(context.window.document.body?.getAttribute("data-worker")).toBe(
        "true",
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("registers a classic Service Worker and exchanges messages", async () => {
    const fetchMock = vi.fn((input: string | URL) => {
      const url = input.toString();
      if (url !== "https://example.test/service-worker.js") {
        return Promise.reject(new TypeError(`Unexpected resource ${url}`));
      }
      return Promise.resolve(
        new Response(
          `
            let installed = false;
            let activated = false;
            self.addEventListener("install", event => {
              event.waitUntil(new Promise(resolve => {
                setTimeout(() => {
                  installed = true;
                  resolve();
                }, 0);
              }));
            });
            self.addEventListener("activate", event => {
              event.waitUntil(Promise.resolve().then(() => {
                activated = true;
              }));
            });
            self.addEventListener("message", event => {
              event.source.postMessage({
                value: event.data.value,
                installed,
                activated,
              });
            });
          `,
          {
            headers: { "content-type": "text/javascript; charset=utf-8" },
          },
        ),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      const context = await open(
        {
          html: `
            <body><script>
              navigator.serviceWorker.addEventListener("message", event => {
                document.body.setAttribute(
                  "data-service-worker",
                  String(
                    event.data.value === 42 &&
                    event.data.installed &&
                    event.data.activated,
                  ),
                );
              });
              (async () => {
                const before = await navigator.serviceWorker.getRegistration("/scope/");
                const registration = await navigator.serviceWorker.register(
                  "/service-worker.js",
                  { scope: "/scope/" },
                );
                const after = await navigator.serviceWorker.getRegistration("/scope/");
                document.body.setAttribute(
                  "data-service-worker-identity",
                  String(
                    before === undefined &&
                    after === registration &&
                    registration.installing === registration.installing,
                  ),
                );
                registration.installing.postMessage({ value: 42 });
              })();
            </script></body>
          `,
          baseURL: "https://example.test/page.html",
        },
        { scripting: "enabled" },
      );

      await waitFor(
        () =>
          context.window.document.body?.getAttribute("data-service-worker") ===
          "true",
      );

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(
        context.window.document.body?.getAttribute(
          "data-service-worker-identity",
        ),
      ).toBe("true");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each([
    ["iso-8859-1", "windows-1252"],
    ["iso-2022-cn-ext", "replacement"],
  ])(
    "exposes the normalized %s document encoding as %s",
    async (label, encoding) => {
      const fetchMock = vi.fn(() =>
        Promise.resolve(
          new Response(`<!doctype html><meta charset="${label}">`, {
            headers: { "content-type": "text/html" },
          }),
        ),
      );
      vi.stubGlobal("fetch", fetchMock);

      try {
        const { document } = (await open("https://example.test/")).window;

        expect(document.characterSet).toBe(encoding);
        expect(document.inputEncoding).toBe(encoding);
        expect(document.charset).toBe(encoding);
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );

  it.each([
    {
      body: new TextEncoder().encode(
        '<!doctype html><meta charset="utf-8"><p>transport</p>',
      ),
      contentType: "text/html; charset=iso-8859-1",
      encoding: "windows-1252",
      source: "transport charset",
    },
    {
      body: new Uint8Array([
        0xef,
        0xbb,
        0xbf,
        ...new TextEncoder().encode(
          '<!doctype html><meta charset="windows-1252"><p>bom</p>',
        ),
      ]),
      contentType: "text/html; charset=iso-8859-1",
      encoding: "UTF-8",
      source: "BOM",
    },
  ])("prefers $source when selecting navigation encoding", async (fixture) => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(fixture.body, {
          headers: { "content-type": fixture.contentType },
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    try {
      const { document } = (await open("https://example.test/")).window;

      expect(document.characterSet).toBe(fixture.encoding);
      expect(document.inputEncoding).toBe(fixture.encoding);
      expect(document.charset).toBe(fixture.encoding);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("parses XML responses and runs classic scripts in document order", async () => {
    const fetchMock = vi.fn((input: string | URL) => {
      const url = input.toString();
      return Promise.resolve(
        url.endsWith("/external.js")
          ? new Response(fixture("xml-navigation-external.js"), {
              headers: { "content-type": "text/javascript; charset=utf-8" },
            })
          : new Response(
              [
                '<html xmlns="http://www.w3.org/1999/xhtml" ',
                'xmlns:g="http://www.w3.org/2000/svg">',
                '<body data-order=""><div id="tests">',
                '<x id="first" class="a"/><g:x id="second" class="a"/>',
                "</div>",
                '<script src="/external.js"/>',
                `<script>${fixture("xml-navigation-inline.js")}</script>`,
                "</body></html>",
              ].join(""),
              {
                headers: {
                  "content-type": "Application/XML; Charset=UTF-8",
                },
              },
            ),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      const context = await open("https://example.test/document.xml", {
        scripting: "enabled",
      });
      const { document } = context.window;

      expect(fetchMock.mock.calls.map(([input]) => input.toString())).toEqual([
        "https://example.test/document.xml",
        "https://example.test/external.js",
      ]);
      expect(document.contentType).toBe("application/xml");
      const tests = document.querySelector("#tests");
      expect(Array.from(document.getElementsByClassName("a"))).toEqual(
        Array.from(tests?.children ?? []),
      );
      expect(document.querySelector("#first")?.parentElement).toBe(tests);
      expect(document.querySelector("#second")?.parentElement).toBe(tests);
      expect(document.body?.getAttribute("data-order")).toBe("external,inline");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("loads document resources against the document base URL", async () => {
    const fetchMock = vi.fn((input: string | URL) => {
      const url = input.toString();
      return Promise.resolve(
        new Response(
          url.endsWith("/external.js")
            ? 'document.body.setAttribute("data-external", "loaded");'
            : "resource",
        ),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      const context = await open(
        {
          html: [
            '<base href="https://wpt.test/resources/">',
            '<link rel="stylesheet" href="support.css">',
            '<link rel="help" href="ignored.html">',
            '<img src="pixel.png">',
            '<script src="external.js"></script>',
            '<script async src="async.js"></script>',
          ].join(""),
          baseURL: "https://wpt.test/example/test.html",
        },
        { scripting: "enabled" },
      );

      expect(fetchMock.mock.calls.map(([input]) => input.toString())).toEqual([
        "https://wpt.test/resources/support.css",
        "https://wpt.test/resources/pixel.png",
        "https://wpt.test/resources/external.js",
        "https://wpt.test/resources/async.js",
      ]);
      expect(context.window.document.body?.getAttribute("data-external")).toBe(
        "loaded",
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("does not share Window state between calls", async () => {
    const first = await open({ html: "<body></body>" });
    const second = await open({ html: "<body></body>" });

    first.window.document.body?.setAttribute("data-context", "first");

    expect(first.window).not.toBe(second.window);
    expect(
      second.window.document.body?.getAttribute("data-context"),
    ).toBeNull();
  });

  it("connects an iframe inserted by a parent document script", async () => {
    const context = await open(
      {
        html: [
          "<body><script>",
          'const frame = document.createElement("iframe");',
          'frame.name = "childFrame";',
          "frame.srcdoc = [",
          '  "<body><p>child</p><script>",',
          '  "document.body.setAttribute(\\"data-executed\\", \\"yes\\");",',
          '  "document.body.setAttribute(\\"data-geometry-width\\",",',
          '  "  String(document.body.getBoundingClientRect().width));",',
          '  "parent.document.body.setAttribute(\\"data-child-parent\\", \\"yes\\");",',
          '  "if (top !== parent || frameElement !== parent.document.querySelector(\\"iframe\\")) {",',
          '  "  throw new Error(\\"invalid child Window relationships\\");",',
          '  "}",',
          '  "<\\/script></body>",',
          '].join("");',
          'frame.addEventListener("load", () => {',
          '  document.body.setAttribute("data-frame-load", "yes");',
          "});",
          "document.body.append(frame);",
          'document.body.setAttribute("data-content-parent",',
          "  String(frame.contentWindow.parent === window));",
          'document.body.setAttribute("data-content-document",',
          "  String(frame.contentWindow.document === frame.contentDocument));",
          'document.body.setAttribute("data-window-named",',
          "  String(window.childFrame === frame.contentWindow));",
          'document.body.setAttribute("data-document-named",',
          "  String(document.childFrame === frame.contentWindow));",
          "</script></body>",
        ].join(""),
      },
      { scripting: "enabled" },
    );
    const iframe = context.window.document.querySelector("iframe");

    expect(iframe).toBeInstanceOf(HTMLIFrameElement);
    expect(
      iframe instanceof HTMLIFrameElement
        ? iframe.contentDocument?.querySelector("p")?.textContent
        : null,
    ).toBe("child");
    expect(
      iframe instanceof HTMLIFrameElement
        ? iframe.contentDocument?.body?.getAttribute("data-executed")
        : null,
    ).toBe("yes");
    expect(
      iframe instanceof HTMLIFrameElement
        ? iframe.contentDocument?.body?.getAttribute("data-geometry-width")
        : null,
    ).toBe("300");
    expect(
      context.window.document.body?.getAttribute("data-child-parent"),
    ).toBe("yes");
    expect(context.window.document.body?.getAttribute("data-frame-load")).toBe(
      "yes",
    );
    for (const name of [
      "data-content-parent",
      "data-content-document",
      "data-window-named",
      "data-document-named",
    ]) {
      expect(context.window.document.body?.getAttribute(name), name).toBe(
        "true",
      );
    }

    if (!(iframe instanceof HTMLIFrameElement)) {
      throw new TypeError("Expected an iframe element");
    }
    const contentWindow = iframe.contentWindow;
    const navigationLoad = new Promise<void>((resolve) => {
      iframe.addEventListener(
        "load",
        () => {
          resolve();
        },
        { once: true },
      );
    });
    iframe.srcdoc = [
      "<body><script>",
      'document.body.setAttribute("data-second-script", "yes");',
      'document.body.setAttribute("data-second-geometry-width",',
      "  String(document.body.getBoundingClientRect().width));",
      "</script></body>",
    ].join("");
    await navigationLoad;
    expect(iframe.contentWindow).toBe(contentWindow);
    expect(
      iframe.contentDocument?.body?.getAttribute("data-second-script"),
    ).toBe("yes");
    expect(
      iframe.contentDocument?.body?.getAttribute("data-second-geometry-width"),
    ).toBe("300");
  });

  it("runs inline and external classic scripts in an iframe src document", async () => {
    const fetchMock = vi.fn((input: string | URL) => {
      const url = input.toString();
      return Promise.resolve(
        url.endsWith("/child.js")
          ? new Response(
              'document.body.setAttribute("data-order", "external");',
              { headers: { "content-type": "text/javascript" } },
            )
          : new Response(
              [
                "<body>",
                '<script src="child.js"></script>',
                "<script>",
                'document.body.setAttribute("data-order",',
                '  document.body.getAttribute("data-order") + ",inline");',
                'parent.document.body.setAttribute("data-child-src", "yes");',
                "</script></body>",
              ].join(""),
              { headers: { "content-type": "text/html; charset=utf-8" } },
            ),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      const context = await open(
        {
          html: '<body><iframe src="child.html"></iframe></body>',
          baseURL: "https://example.test/path/page.html",
        },
        { scripting: "enabled" },
      );
      const iframe = context.window.document.querySelector("iframe");

      expect(fetchMock.mock.calls.map(([input]) => input.toString())).toEqual([
        "https://example.test/path/child.html",
        "https://example.test/path/child.js",
      ]);
      expect(
        iframe instanceof HTMLIFrameElement
          ? iframe.contentDocument?.body?.getAttribute("data-order")
          : null,
      ).toBe("external,inline");
      expect(context.window.document.body?.getAttribute("data-child-src")).toBe(
        "yes",
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("reports page errors and forwards page console calls to the host", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);

    try {
      const context = await open(
        {
          html: [
            "<body><script>",
            "document.body.setAttribute(",
            '  "data-host-members",',
            "  typeof window.onerror,",
            ");",
            'console.log("page output", 7);',
            "window.onerror = function (message, source, lineno, colno, error) {",
            '  document.body.setAttribute("data-page-error", [',
            "    this === window,",
            '    message === "TypeError: page failure",',
            '    source === "https://example.test/page.html",',
            "    lineno === 0,",
            "    colno === 0,",
            "    error instanceof TypeError,",
            '  ].join(","));',
            "  return true;",
            "};",
            'throw new TypeError("page failure");',
            "</script><script>",
            'document.body.setAttribute("data-after-error", "executed");',
            "</script></body>",
          ].join("\n"),
          baseURL: "https://example.test/page.html",
        },
        { scripting: "enabled" },
      );
      const errors: { message: string; url: string; stack?: string }[] = [];

      context.window.onerror((error) => {
        errors.push(error);
      });

      expect(
        context.window.document.body?.getAttribute("data-host-members"),
      ).toBe("object");
      expect(
        context.window.document.body?.getAttribute("data-page-error"),
      ).toBe("true,true,true,true,true,true");
      expect(
        context.window.document.body?.getAttribute("data-after-error"),
      ).toBe("executed");
      expect(log).toHaveBeenCalledWith("page output", "7");
      expect(errors).toHaveLength(1);
      expect(errors[0]).toMatchObject({
        message: "TypeError: page failure",
        url: "https://example.test/page.html",
      });
      expect(errors[0]?.stack).toContain("TypeError: page failure");
    } finally {
      log.mockRestore();
    }
  });

  it("reports custom element constructor exceptions without a host stack", async () => {
    const context = await open(
      {
        html: [
          `<body><script>${fixture("custom-element-constructor-failure.js")}</script>`,
          "<x-constructor-failure></x-constructor-failure>",
          '<p id="after-constructor"></p>',
          "</body>",
        ].join("\n"),
        baseURL: "https://example.test/custom-element.html",
      },
      { scripting: "enabled" },
    );
    const errors: { message: string; url: string; stack?: string }[] = [];

    context.window.onerror((error) => {
      errors.push(error);
    });

    expect(
      context.window.document.querySelector("#after-constructor"),
    ).not.toBeNull();
    expect(errors).toHaveLength(1);
    expect(errors[0]?.message).toContain("custom element constructor failure");
    expect(errors[0]?.url).toBe("https://example.test/custom-element.html");
    expect(errors[0]?.stack).not.toContain("file:///workspace");
    expect(errors[0]?.stack).not.toContain("dom-realm-binding-context");
  });
});
