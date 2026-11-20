const button = testDocument.querySelector("button");
let received = null;
button.addEventListener("click", (event) => {
  received = event;
});

if (button.click() !== undefined) {
  throw new Error("click() did not return undefined");
}
if (
  !(received instanceof MouseEvent) ||
  received.type !== "click" ||
  !received.bubbles ||
  !received.cancelable ||
  !received.composed
) {
  throw new Error("click() did not dispatch the expected MouseEvent");
}

let invalidReceiverThrew = false;
try {
  HTMLElement.prototype.click.call(testDocument);
} catch (error) {
  invalidReceiverThrew = error instanceof TypeError;
}
if (!invalidReceiverThrew) {
  throw new Error("click() accepted an invalid receiver");
}
