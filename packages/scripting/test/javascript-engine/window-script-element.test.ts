import { readFileSync } from "node:fs";

import { HTMLIFrameElement } from "@palim/core";
import { describe, expect, it } from "vitest";

import { WindowExecutionEnvironment } from "../helper/window-execution-environment.js";

function fixture(name: string): string {
  return readFileSync(
    new URL(`../fixtures/window-script-element/${name}`, import.meta.url),
    "utf8",
  );
}

describe("parser-inserted classic scripts", () => {
  it("pushes same-document history and snapshots the page state", async () => {
    const environment = new WindowExecutionEnvironment({
      url: "https://example.test/initial",
    });
    const document = await environment.loadHTML(`
      <base href="/base/"><body><script>
        const data = { count: 1, items: [, "text"] };
        data.self = data;
        history.pushState(data, "", "next?updated=1");
        data.count = 2;
        const state = history.state;
        let crossOrigin, cloneError;
        try { history.pushState({}, "", "https://other.test/"); }
        catch (error) { crossOrigin = error.name; }
        try { history.pushState(() => {}, "", "bad"); }
        catch (error) { cloneError = error.name; }
        document.body.dataset.history = String(
          history === window.history && history instanceof History &&
          history.length === 2 && history.state === state &&
          state.count === 1 && state.self === state &&
          state.items.length === 2 && !(0 in state.items) &&
          crossOrigin === "SecurityError" && cloneError === "DataCloneError" &&
          document.URL === "https://example.test/base/next?updated=1" &&
          location.href === document.URL
        );
      </script>
    `);
    expect(document.body?.getAttribute("data-history")).toBe("true");
  });

  it("keeps parsed document URLs tied to the iframe realm after pushState", async () => {
    const environment = new WindowExecutionEnvironment({
      url: "https://example.test/parent",
      resourceLoader: {
        load() {
          return Promise.resolve({
            body: Buffer.from(`
              <base href="/child-base/"><body><script>
                const parse = () => [
                  new DOMParser().parseFromString("<p>child</p>", "text/html"),
                  Document.parseHTMLUnsafe("<p>child</p>")
                ];
                const before = parse();
                history.pushState(null, "", "after");
                const after = parse();
                document.body.dataset.history = JSON.stringify([
                  ...before.map(doc => [doc.URL, doc.baseURI]),
                  ...after.map(doc => [doc.URL, doc.baseURI]),
                  parent.document.URL
                ]);
              </script>
            `),
          });
        },
      },
    });
    const document = await environment.loadHTML(`
      <script>history.pushState(null, "", "/parent-after");</script>
      <iframe src="/child"></iframe>
    `);
    const frame = document.querySelector("iframe");
    expect(
      frame instanceof HTMLIFrameElement &&
        frame.contentDocument?.body?.getAttribute("data-history"),
    ).toBe(
      JSON.stringify([
        ["https://example.test/child", "https://example.test/child"],
        ["about:blank", "about:blank"],
        [
          "https://example.test/child-base/after",
          "https://example.test/child-base/after",
        ],
        ["about:blank", "about:blank"],
        "https://example.test/parent-after",
      ]),
    );
  });

  it("returns the active document's Window Location object", async () => {
    const environment = new WindowExecutionEnvironment({
      url: "https://example.test/page.html?view=main",
    });
    const document = await environment.loadHTML(`
      <body><iframe></iframe><script>
        const frame = document.querySelector("iframe");
        const child = frame.contentDocument;
        const matches = document.location === window.location &&
          document.location.search === "?view=main" &&
          child.location === frame.contentWindow.location &&
          child.location !== document.location &&
          document.implementation.createHTMLDocument("").location === null;
        frame.remove();
        document.body.setAttribute("data-location", String(
          matches && child.location === null
        ));
      </script>
    `);
    expect(document.body?.getAttribute("data-location")).toBe("true");
  });

  it("exposes live child Window indices on the WindowProxy", async () => {
    const environment = new WindowExecutionEnvironment();
    const document = await environment.loadHTML(`
      <body><iframe id="first"></iframe><iframe id="second"></iframe>
      <script>
        const first = document.getElementById("first");
        const second = document.getElementById("second");
        const before = frames[0] === first.contentWindow &&
          window[1] === second.contentWindow &&
          Object.hasOwn(window, "0");
        first.remove();
        document.body.setAttribute("data-indexed", String(
          before && frames[0] === second.contentWindow &&
          window[1] === undefined && !Object.hasOwn(window, "1")
        ));
      </script>
    `);
    expect(document.body?.getAttribute("data-indexed")).toBe("true");
  });

  it("loads an iframe document from a page-created Blob URL", async () => {
    const environment = new WindowExecutionEnvironment({
      url: "https://example.test/page.html",
    });

    const document = await environment.loadHTML(
      [
        "<body><script>",
        'const blob = new Blob(["<p id=blob-content>loaded</p>"],',
        '  { type: "text/html" });',
        'const frame = document.createElement("iframe");',
        "frame.src = URL.createObjectURL(blob);",
        "document.body.append(frame);",
        "</script></body>",
      ].join("\n"),
    );

    const frame = document.querySelector("iframe");
    expect(frame).toBeInstanceOf(HTMLIFrameElement);
    expect(
      (frame as HTMLIFrameElement).contentDocument?.querySelector(
        "#blob-content",
      )?.textContent,
    ).toBe("loaded");
  });

  it("runs inline scripts in the active Window realm", async () => {
    const environment = new WindowExecutionEnvironment({
      url: "https://example.test/page.html",
    });
    const activeDocument = environment.window.document;

    const document = await environment.loadHTML(
      [
        '<!doctype html><html><body><p id="before">before</p>',
        '<script type="text/javascript">',
        fixture("first.js"),
        "</script><script>",
        fixture("second.js"),
        '</script><p id="after">after</p></body></html>',
      ].join(""),
    );

    expect(document).toBe(activeDocument);
    expect(environment.window.document).toBe(activeDocument);
    expect(document.defaultView).toBe(environment.window);
    expect(document.body?.getAttribute("data-first")).toBe("before");
    expect(document.body?.getAttribute("data-order")).toBe("first,second");
    expect(document.querySelector("#after")?.textContent).toBe("after");
    expect(environment.scriptResults).toHaveLength(2);
    expect(
      environment.scriptResults.map((result) =>
        result.type === "execution" ? result.result.type : result.type,
      ),
    ).toEqual(["normal", "normal"]);
  });

  it("returns parser script writes to the active document parser session", async () => {
    const environment = new WindowExecutionEnvironment();

    const document = await environment.loadHTML(
      [
        '<body><p id="before">before</p><script>',
        'document.write("<p id=written>written</p>");',
        '</script><p id="after">after</p></body>',
      ].join(""),
    );

    expect(
      Array.from(document.body?.children ?? [], (element) => element?.id),
    ).toEqual(["before", "", "written", "after"]);
    expect(document.querySelector("#written")?.textContent).toBe("written");
    expect(environment.scriptResults).toHaveLength(1);
  });

  it("keeps DOMParser metadata and parsed scripts inactive", async () => {
    const environment = new WindowExecutionEnvironment({
      url: "https://example.test/path/page.html",
    });

    const document = await environment.loadHTML(
      `<body><script>${fixture("domparser-metadata-and-scripting.js")}</script></body>`,
    );

    expect(document.body?.getAttribute("data-domparser-state")).toBe("valid");
    expect(environment.scriptResults).toHaveLength(1);
  });

  it("dispatches Window load after parsing and subresource loading", async () => {
    const environment = new WindowExecutionEnvironment();

    const document = await environment.loadHTML(
      [
        "<body><script>",
        'addEventListener("load", function () {',
        '  document.body.setAttribute("data-load", "complete");',
        "});",
        "</script></body>",
      ].join(""),
    );

    expect(document.body?.getAttribute("data-load")).toBe("complete");
  });

  it("continues parsing and running scripts after script failures", async () => {
    const environment = new WindowExecutionEnvironment();

    const document = await environment.loadHTML(
      [
        "<body><script>",
        fixture("syntax-error.js"),
        "</script><script>",
        fixture("runtime-error.js"),
        "</script><script>",
        fixture("after-errors.js"),
        '</script><p id="parsed-after-errors"></p></body>',
      ].join(""),
    );

    expect(
      environment.scriptResults.map((result) =>
        result.type === "execution" ? result.result.type : result.type,
      ),
    ).toEqual(["throw", "throw", "normal"]);
    expect(document.body?.getAttribute("data-after-errors")).toBe("executed");
    expect(document.querySelector("#parsed-after-errors")).not.toBeNull();
  });

  it("reports syntax and runtime exceptions to page and host handlers", async () => {
    const environment = new WindowExecutionEnvironment({
      url: "https://example.test/page.html",
    });
    const hostReports: string[] = [];
    environment.window.onerror((report) => {
      hostReports.push(report.message);
    });

    const document = await environment.loadHTML(
      [
        "<body><script>",
        "window.pageReports = [];",
        "window.onerror = function (message, source, line, column, error) {",
        "  pageReports.push([message, source, line, column, error?.name]);",
        "  return true;",
        "};",
        "</script><script>",
        "const = 1;",
        "</script><script>",
        'throw new TypeError("runtime failure");',
        "</script><script>",
        'document.body.setAttribute("data-page-reports",',
        '  pageReports.map((report) => report.join("|")).join(","));',
        "</script></body>",
      ].join("\n"),
    );

    expect(document.body?.getAttribute("data-page-reports")).toMatch(
      /^SyntaxError:.*\|https:\/\/example\.test\/page\.html\|0\|0\|SyntaxError,TypeError: runtime failure\|https:\/\/example\.test\/page\.html\|0\|0\|TypeError$/,
    );
    expect(hostReports).toHaveLength(2);
    expect(hostReports[0]).toMatch(/^SyntaxError:/);
    expect(hostReports[1]).toBe("TypeError: runtime failure");
  });

  it("loads an external script before parsing subsequent markup", async () => {
    const requests: string[] = [];
    const resource = Promise.withResolvers<{ body: Uint8Array }>();
    const environment = new WindowExecutionEnvironment({
      url: "https://example.test/path/page.html",
      resourceLoader: {
        load(url) {
          requests.push(url.href);
          if (url.href.endsWith("/ignored.js")) {
            return Promise.resolve({
              body: Buffer.from(
                'document.body.setAttribute("data-async", "executed");',
              ),
            });
          }
          return resource.promise;
        },
      },
    });

    const loading = environment.loadHTML(
      [
        '<body><p id="before">before</p>',
        '<script src="scripts/first.js"></script>',
        '<script src="scripts/ignored.js" async></script>',
        "<script>",
        fixture("second.js"),
        "</script>",
        '<p id="after">after</p></body>',
      ].join(""),
    );

    expect(requests).toEqual(["https://example.test/path/scripts/first.js"]);
    expect(environment.window.document.querySelector("#before")).not.toBeNull();
    expect(environment.window.document.querySelector("#after")).toBeNull();

    resource.resolve({ body: Buffer.from(fixture("first.js")) });
    const document = await loading;

    expect(document.querySelector("#after")?.textContent).toBe("after");
    expect(document.body?.getAttribute("data-order")).toBe("first,second");
    expect(
      environment.scriptResults.map((result) =>
        result.type === "execution" ? result.result.type : result.type,
      ),
    ).toEqual(["normal", "normal", "normal"]);
    expect(document.body?.getAttribute("data-async")).toBe("executed");
    expect(environment.scriptResults[0]?.url).toBe(
      "https://example.test/path/scripts/first.js",
    );
  });

  it("exposes the external classic script as document.currentScript", async () => {
    const environment = new WindowExecutionEnvironment({
      url: "https://example.test/page.html",
      resourceLoader: {
        load() {
          return Promise.resolve({
            body: Buffer.from(fixture("records-current-script-dataset.js")),
          });
        },
      },
    });

    const document = await environment.loadHTML(
      '<body><script src="current.js" data-run-type="url"></script></body>',
    );

    expect(document.body?.getAttribute("data-run-type")).toBe("url");
    expect(document.currentScript).toBeNull();
  });

  it("restores document.currentScript after reentrant script execution", async () => {
    const environment = new WindowExecutionEnvironment();

    const document = await environment.loadHTML(
      `<body><script id="outer">${fixture("records-nested-current-script.js")}</script></body>`,
    );

    expect(document.body?.getAttribute("data-current-script-order")).toBe(
      "outer,inner,outer",
    );
    expect(document.currentScript).toBeNull();
  });

  it("records external load failures and skips unsupported script categories", async () => {
    const environment = new WindowExecutionEnvironment({
      url: "https://example.test/page.html",
    });
    const unexpected = fixture("unexpected.js");

    const document = await environment.loadHTML(
      [
        '<script src="external.js">',
        unexpected,
        '</script><script type="module">',
        unexpected,
        '</script><script type="importmap">',
        unexpected,
        '</script><script type="application/json">',
        unexpected,
        '</script><script type=" ">',
        unexpected,
        "</script><script nomodule>",
        unexpected,
        "</script><template><script>",
        unexpected,
        "</script></template><p id=after></p>",
      ].join(""),
    );

    expect(environment.scriptResults).toHaveLength(1);
    expect(environment.scriptResults[0]).toMatchObject({
      type: "load-error",
      error: "missing-loader",
      url: "https://example.test/external.js",
    });
    expect(document.querySelector("#after")).not.toBeNull();
  });

  it("continues parsing after the resource loader fails", async () => {
    const environment = new WindowExecutionEnvironment({
      url: "https://example.test/page.html",
      resourceLoader: {
        load() {
          return Promise.reject(new Error("unavailable"));
        },
      },
    });

    const document = await environment.loadHTML(
      [
        '<body><script src="failure.js"></script><script>',
        fixture("after-load-failure.js"),
        '</script><p id="after-failure"></p></body>',
      ].join(""),
    );

    expect(environment.scriptResults[0]).toMatchObject({
      type: "load-error",
      error: "load-failure",
      url: "https://example.test/failure.js",
    });
    expect(environment.scriptResults[1]?.type).toBe("execution");
    expect(document.body?.getAttribute("data-after-load-failure")).toBe(
      "executed",
    );
    expect(document.querySelector("#after-failure")).not.toBeNull();
  });

  it("runs dynamic inline scripts after batched DOM insertion", async () => {
    const environment = new WindowExecutionEnvironment();
    const errors: string[] = [];
    environment.window.onerror((report) => {
      errors.push(report.message);
    });

    const document = await environment.loadHTML(
      [
        '<body><script id="parser-empty"></script><script>',
        "window.dynamicOrder = [];",
        'document.querySelector("#parser-empty").appendChild(document.createTextNode("dynamicOrder.push(\'parser-empty\');"));',
        'const container = document.createElement("div");',
        'const first = document.createElement("script");',
        'const second = document.createElement("script");',
        'const third = document.createElement("script");',
        'first.textContent = `third.appendChild(document.createTextNode("dynamicOrder.push(\'third\');")); dynamicOrder.push("first");`;',
        'second.textContent = `dynamicOrder.push("second");`;',
        "container.append(first, second, third);",
        "document.body.append(container);",
        'document.body.setAttribute("data-dynamic-order", dynamicOrder.join(","));',
        "</script></body>",
      ].join(""),
    );

    expect(errors).toEqual([]);
    expect(document.body?.getAttribute("data-dynamic-order")).toBe(
      "parser-empty,third,first,second",
    );
  });

  it("runs contextual fragment external scripts asynchronously", async () => {
    const slow = Promise.withResolvers<{ body: Uint8Array }>();
    const requests: string[] = [];
    const environment = new WindowExecutionEnvironment({
      url: "https://example.test/page.html",
      resourceLoader: {
        load(url) {
          requests.push(url.href);
          if (url.href.endsWith("/slow.js")) {
            return slow.promise;
          }
          return Promise.resolve({
            body: Buffer.from("window.contextualOrder.push('fast');"),
          });
        },
      },
    });

    const loading = environment.loadHTML(
      [
        "<body><script>",
        "window.contextualOrder = [];",
        "const inert = document.createElement('div');",
        "inert.innerHTML = '<script>window.contextualOrder.push(\"inert\");<' + '/script>';",
        "document.body.append(inert);",
        "const range = document.createRange();",
        "range.selectNodeContents(document.body);",
        "const markup = '<script src=\"slow.js\"><' + '/script>' +",
        "  '<script src=\"fast.js\"><' + '/script>' +",
        "  '<script>window.contextualOrder.push(\"inline\");<' + '/script>';",
        "const fragment = range.createContextualFragment(markup);",
        "document.body.setAttribute('data-contextual-async',",
        "  Array.from(fragment.querySelectorAll('script')).map((script) => script.async).join(','));",
        "document.body.setAttribute('data-contextual-src', fragment.querySelector('script').src);",
        "document.body.append(fragment);",
        "document.body.setAttribute('data-contextual-immediate', contextualOrder.join(','));",
        "</script></body>",
      ].join(""),
    );

    expect(requests).toEqual([
      "https://example.test/slow.js",
      "https://example.test/fast.js",
    ]);
    expect(
      environment.window.document.body?.getAttribute("data-contextual-async"),
    ).toBe("true,true,true");
    expect(
      environment.window.document.body?.getAttribute("data-contextual-src"),
    ).toBe("https://example.test/slow.js");
    expect(
      environment.window.document.body?.getAttribute(
        "data-contextual-immediate",
      ),
    ).toBe("inline");

    slow.resolve({
      body: Buffer.from("window.contextualOrder.push('slow');"),
    });
    const document = await loading;
    expect(document.body?.getAttribute("data-contextual-immediate")).toBe(
      "inline",
    );
    expect(environment.scriptResults).toHaveLength(4);
    expect(
      environment.scriptResults.map((result) =>
        result.type === "execution" ? result.element.getAttribute("src") : null,
      ),
    ).toEqual([null, null, "fast.js", "slow.js"]);
  });

  it("runs unsafe HTML insertion scripts in a connected shadow tree", async () => {
    const environment = new WindowExecutionEnvironment();

    const document = await environment.loadHTML(
      [
        "<body><div id='host'></div><script>",
        "window.shadowScriptRan = false;",
        "const shadow = document.querySelector('#host').attachShadow({ mode: 'open' });",
        "shadow.setHTMLUnsafe('<script>window.shadowScriptRan = true;<' + '/script>', { runScripts: true });",
        "document.body.setAttribute('data-shadow-connected', String(shadow.querySelector('script').isConnected));",
        "document.body.setAttribute('data-shadow-script-ran', String(window.shadowScriptRan));",
        "</script></body>",
      ].join(""),
    );

    expect(document.body?.getAttribute("data-shadow-connected")).toBe("true");
    expect(document.body?.getAttribute("data-shadow-script-ran")).toBe("true");
  });

  it("runs a shadow-tree script when its host becomes connected", async () => {
    const environment = new WindowExecutionEnvironment();

    const document = await environment.loadHTML(
      [
        "<body><script>",
        "window.shadowTreeScriptExecutions = 0;",
        'const host = document.createElement("div");',
        'const shadow = host.attachShadow({ mode: "closed" });',
        'const script = document.createElement("script");',
        'script.text = "window.shadowTreeScriptExecutions++;";',
        "shadow.append(script);",
        'document.body.setAttribute("data-shadow-before", String(shadowTreeScriptExecutions));',
        "document.body.append(host);",
        'document.body.setAttribute("data-shadow-after", String(shadowTreeScriptExecutions));',
        "</script></body>",
      ].join(""),
    );

    expect(document.body?.getAttribute("data-shadow-before")).toBe("0");
    expect(document.body?.getAttribute("data-shadow-after")).toBe("1");
  });

  it("defers reentrant streaming operations until the current chunk ends", async () => {
    const environment = new WindowExecutionEnvironment();

    const document = await environment.loadHTML(
      `<body><div id="write-target"></div><div id="abort-target"></div><script>${fixture("streaming-reentrancy.js")}</script></body>`,
    );

    expect(document.body?.getAttribute("data-streaming-write-at-script")).toBe(
      "a",
    );
    expect(document.body?.getAttribute("data-streaming-write-after")).toBe(
      "a,b,c",
    );
    expect(document.body?.getAttribute("data-streaming-abort-after")).toBe(
      "a,b,c,d",
    );
  });

  it("skips a dynamic script removed by an earlier post-connection step", async () => {
    const environment = new WindowExecutionEnvironment();

    const document = await environment.loadHTML(
      [
        "<body><script>",
        "const fragment = document.createDocumentFragment();",
        'window.firstDynamic = fragment.appendChild(document.createElement("script"));',
        'window.secondDynamic = fragment.appendChild(document.createElement("script"));',
        "window.secondDynamicRan = false;",
        'firstDynamic.textContent = "secondDynamic.remove();";',
        'secondDynamic.textContent = "secondDynamicRan = true;";',
        "document.body.append(fragment);",
        'document.body.setAttribute("data-second-ran", String(secondDynamicRan));',
        "</script></body>",
      ].join(""),
    );

    expect(document.body?.getAttribute("data-second-ran")).toBe("false");
  });
});
