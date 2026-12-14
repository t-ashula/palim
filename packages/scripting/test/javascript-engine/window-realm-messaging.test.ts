import { describe, expect, it } from "vitest";

import { WindowExecutionEnvironment } from "../helper/window-execution-environment.js";

describe("Window.postMessage", () => {
  it("settles a pending command once and clears trust on redispatch", async () => {
    const environment = new WindowExecutionEnvironment();
    const document = await environment.loadHTML(`
      <body><script>
        const pending = new Map();
        const receiver = new EventTarget();
        receiver.addEventListener("message", e => {
          document.body.dataset.redispatched = String(e.isTrusted);
        });
        addEventListener("message", function receive(e) {
          const {cmd_id, message} = e.data;
          const resolve = pending.get(cmd_id);
          pending.delete(cmd_id);
          resolve(JSON.parse(message).result);
          e.stopImmediatePropagation();
          try { receiver.dispatchEvent(e); }
          catch (error) { document.body.dataset.busy = error.name; }
          document.body.dataset.trusted = String(e.isTrusted);
          Promise.resolve().then(() => receiver.dispatchEvent(e));
        });
        onmessage = () => { document.body.dataset.leaked = "true"; };
        postMessage({type: "testdriver-complete", cmd_id: 0, status: "success",
          message: JSON.stringify({result: 42})}, "*");
        new Promise(resolve => pending.set(0, resolve)).then(value => {
          document.body.dataset.result = String(value);
        });
      </script>
    `);
    await expect
      .poll(() => document.body?.getAttribute("data-redispatched"))
      .toBe("false");
    expect(document.body?.getAttribute("data-trusted")).toBe("true");
    expect(document.body?.getAttribute("data-busy")).toBe("InvalidStateError");
    expect(document.body?.getAttribute("data-result")).toBe("42");
    expect(document.body?.getAttribute("data-leaked")).toBeNull();
  });

  it("delivers snapshots in task order and filters by origin", async () => {
    const environment = new WindowExecutionEnvironment({
      url: "https://example.test/a",
    });
    const document = await environment.loadHTML(`
      <body><script>
        "use strict";
        const order = [];
        const item = {value: 1};
        const data = {a: item, b: item, list: [,item]};
        data.self = data;
        postMessage("ignored", "https://other.test");
        postMessage(data);
        item.value = 2;
        postMessage("done", {targetOrigin: "https://example.test:443/path"});
        Promise.resolve().then(() => order.push("microtask"));
        onmessage = function(e) {
          if (typeof e.data === "string") {
            order.push(e.data);
          } else {
            const copy = e.data;
            order.push(e instanceof MessageEvent && e.isTrusted &&
              this === window && e.source === window && e.target === window &&
              e.origin === "https://example.test" && e.ports.length === 0 &&
              copy !== data && copy.self === copy && copy.a === copy.b &&
              copy.a.value === 1 && !(0 in copy.list) && copy.list[1] === copy.a);
          }
          document.body.dataset.order = order.join(",");
        };
        order.push("sync");
      </script>
    `);
    await expect
      .poll(() => document.body?.getAttribute("data-order"))
      .toBe("sync,microtask,true,done");
  });

  it("returns conversion and serialization errors to the caller", async () => {
    const environment = new WindowExecutionEnvironment();
    const document = await environment.loadHTML(`
      <body><script>
        const token = {};
        const errors = [];
        for (const send of [
          () => postMessage(),
          () => postMessage(() => {}, {targetOrigin: "bad origin"}),
          () => postMessage(() => {}, "*"),
          () => postMessage(document, "*"),
          () => postMessage(1, {transfer: null}),
          () => postMessage({get key() { throw token; }}),
          () => postMessage(1, {get targetOrigin() { throw token; }}),
        ]) {
          try { send(); }
          catch (e) { errors.push(e === token ? "token" : e.name); }
        }
        document.body.dataset.errors = errors.join(",");
      </script>
    `);
    expect(document.body?.getAttribute("data-errors")).toBe(
      "TypeError,SyntaxError,DataCloneError,DataCloneError,TypeError,token,token",
    );
  });

  it("reconstructs messages in the destination realm and replies to the sender", async () => {
    const environment = new WindowExecutionEnvironment({
      url: "https://parent.test/",
      resourceLoader: {
        load() {
          return Promise.resolve({
            body: Buffer.from(`
            <script>
              addEventListener("message", e => {
                e.source.postMessage({
                  ok: e.source === parent && e.origin === "https://parent.test" &&
                    e.data instanceof Object && e.data.items instanceof Array &&
                    e.data.items[0] === 9
                }, e.origin);
              });
            </script>
          `),
          });
        },
      },
    });
    const document = await environment.loadHTML(`
      <body><iframe src="https://child.test/frame"></iframe>
      <script>
        onmessage = e => {
          document.body.dataset.reply = String(e.source === frames[0] &&
            e.origin === "https://child.test" && e.data instanceof Object && e.data.ok);
        };
        window.onload = () => frames[0].postMessage({items:[9]}, "*");
      </script>
    `);
    await expect
      .poll(() => document.body?.getAttribute("data-reply"))
      .toBe("true");
  });
});
