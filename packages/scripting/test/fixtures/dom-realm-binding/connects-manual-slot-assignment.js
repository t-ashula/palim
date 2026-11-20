const host = testDocument.querySelector("div");
const slottable = host.querySelector("p");
const shadowRoot = host.attachShadow({
  mode: "open",
  slotAssignment: "manual",
});
const first = testDocument.createElement("slot");
const second = testDocument.createElement("slot");
shadowRoot.append(first, second);

if (shadowRoot.slotAssignment !== "manual") {
  throw new Error("manual slot assignment mode was not exposed");
}
if (first.assign(slottable, slottable) !== undefined) {
  throw new Error("HTMLSlotElement.assign did not return undefined");
}
if (first.assignedNodes().length !== 1 || slottable.assignedSlot !== first) {
  throw new Error("manual assignment was not observable");
}
second.assign(slottable);
if (
  first.assignedNodes().length !== 0 ||
  second.assignedNodes()[0] !== slottable ||
  slottable.assignedSlot !== second
) {
  throw new Error("manual reassignment did not replace the previous slot");
}

let invalidArgument;
try {
  first.assign({});
} catch (error) {
  invalidArgument = error;
}
if (!(invalidArgument instanceof TypeError)) {
  throw new Error("invalid assign argument did not throw a TypeError");
}

let invalidMode;
try {
  testDocument.createElement("section").attachShadow({
    mode: "open",
    slotAssignment: "invalid",
  });
} catch (error) {
  invalidMode = error;
}
if (!(invalidMode instanceof TypeError)) {
  throw new Error("invalid slotAssignment did not throw a TypeError");
}
