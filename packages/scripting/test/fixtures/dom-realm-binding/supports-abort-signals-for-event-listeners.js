const target = new EventTarget();
const controller = new AbortController();
let calls = 0;
function listener() {
  calls += 1;
}
target.addEventListener("signal", listener, {
  signal: controller.signal,
});
target.dispatchEvent(new Event("signal"));
controller.abort();
const firstReason = controller.signal.reason;
controller.abort(new Error("replacement"));
if (
  !(firstReason instanceof DOMException) ||
  firstReason.name !== "AbortError"
) {
  throw new Error("default abort reason was not a realm AbortError");
}
if (controller.signal.reason !== firstReason) {
  throw new Error("a repeated abort replaced the first reason");
}
let thrownReason;
try {
  controller.signal.throwIfAborted();
} catch (error) {
  thrownReason = error;
}
if (thrownReason !== firstReason) {
  throw new Error("throwIfAborted did not throw the stored reason");
}
target.dispatchEvent(new Event("signal"));
target.addEventListener("signal", listener, {
  signal: controller.signal,
});
target.dispatchEvent(new Event("signal"));
if (calls !== 1 || !controller.signal.aborted) {
  throw new Error("abort signal did not remove the listener");
}

let threw = false;
try {
  target.addEventListener("signal", null, { signal: null });
} catch (error) {
  threw = error instanceof TypeError;
}
if (!threw) {
  throw new Error("null signal did not throw a TypeError");
}
