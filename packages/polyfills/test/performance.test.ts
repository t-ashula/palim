import { HTMLIFrameElement, open } from "palim";
import { describe, expect, it } from "vitest";

import { performancePolyfill } from "../src/performance.js";

describe("performancePolyfill", () => {
  it("does not add globals when the extension is absent", async () => {
    const { window } = await open(
      {
        html: `<body><script>
          document.body.dataset.globals = [
            typeof Performance,
            typeof performance
          ].join(",");
        </script></body>`,
      },
      { scripting: "enabled" },
    );

    expect(window.document.body?.getAttribute("data-globals")).toBe(
      "undefined,undefined",
    );
  });

  it("uses the injected host clock", async () => {
    let now = 125;
    const { window } = await open(
      {
        html: `<body><script>
          const first = performance.now();
          const second = performance.now();
          document.body.dataset.values = JSON.stringify({
            globals: [typeof Performance, typeof performance],
            same: performance === performance,
            instance: performance instanceof Performance,
            eventTarget: performance instanceof EventTarget,
            first,
            second,
            timeOrigin: performance.timeOrigin,
            json: performance.toJSON()
          });
        </script></body>`,
      },
      {
        scripting: "enabled",
        extensions: [
          performancePolyfill({
            timeOrigin: 100,
            now: () => {
              now += 25;
              return now;
            },
          }),
        ],
      },
    );

    expect(
      JSON.parse(window.document.body?.getAttribute("data-values") ?? "null"),
    ).toEqual({
      globals: ["function", "object"],
      same: true,
      instance: true,
      eventTarget: true,
      first: 150,
      second: 175,
      timeOrigin: 100,
      json: { timeOrigin: 100 },
    });
  });

  it("rejects construction and incompatible receivers", async () => {
    const { window } = await open(
      {
        html: `<body><script>
          const errors = [];
          for (const callback of [
            () => new Performance(),
            () => performance.now.call({}),
            () => performance.toJSON.call({})
          ]) {
            try {
              callback();
            } catch (error) {
              errors.push(error instanceof TypeError);
            }
          }
          document.body.dataset.errors = JSON.stringify(errors);
        </script></body>`,
      },
      {
        scripting: "enabled",
        extensions: [
          performancePolyfill({ timeOrigin: 0, now: () => Date.now() }),
        ],
      },
    );

    expect(
      JSON.parse(window.document.body?.getAttribute("data-errors") ?? "null"),
    ).toEqual([true, true, true]);
  });

  it("uses the same scale as Event timeStamp with the pseudo clock", async () => {
    const { window } = await open(
      {
        html: `<body><script>
          const before = performance.now();
          const event = new Event("test");
          const after = performance.now();
          document.body.dataset.inRange = String(
            before <= event.timeStamp && event.timeStamp <= after
          );
        </script></body>`,
      },
      {
        scripting: "enabled",
        extensions: [
          performancePolyfill({ timeOrigin: 0, now: () => Date.now() }),
        ],
      },
    );

    expect(window.document.body?.getAttribute("data-in-range")).toBe("true");
  });

  it("creates separate objects for parent and child Window realms", async () => {
    const extension = performancePolyfill({
      timeOrigin: 0,
      now: () => Date.now(),
    });
    const { window } = await open(
      {
        html: `<body>
          <iframe srcdoc="<body></body>"></iframe>
          <script>
            const child = document.querySelector("iframe").contentWindow;
            document.body.dataset.separate = String(
              child.Performance !== Performance &&
              child.performance !== performance &&
              child.performance instanceof child.Performance
            );
          </script>
        </body>`,
      },
      { scripting: "enabled", extensions: [extension] },
    );

    expect(window.document.querySelector("iframe")).toBeInstanceOf(
      HTMLIFrameElement,
    );
    expect(window.document.body?.getAttribute("data-separate")).toBe("true");
  });

  it("makes the global performance property replaceable", async () => {
    const { window } = await open(
      {
        html: `<body><script>
          const original = performance;
          performance = { replaced: true };
          document.body.dataset.replaced = String(
            performance !== original && performance.replaced
          );
        </script></body>`,
      },
      {
        scripting: "enabled",
        extensions: [
          performancePolyfill({ timeOrigin: 0, now: () => Date.now() }),
        ],
      },
    );

    expect(window.document.body?.getAttribute("data-replaced")).toBe("true");
  });
});
