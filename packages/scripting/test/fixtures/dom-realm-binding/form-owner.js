const first = testDocument.querySelector("#first");
const second = testDocument.querySelector("#second");
const control = testDocument.body.lastElementChild;
const descriptor = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(control),
  "form",
);
if (
  typeof descriptor?.get !== "function" ||
  descriptor.set !== undefined ||
  !descriptor.enumerable ||
  !descriptor.configurable
) {
  throw new Error(
    "Expected a readonly form attribute on the control prototype",
  );
}

const other = testDocument.createElement(
  control.localName === "input" ? "button" : "input",
);
try {
  descriptor.get.call(other);
  throw new Error("form getter accepted a different control interface");
} catch (error) {
  if (!(error instanceof TypeError)) throw error;
}

if (control.form !== null) throw new Error("Expected no owner initially");
first.moveBefore(control, null);
if (control.form !== first) throw new Error("Expected the ancestor form");
control.setAttribute("form", "second");
if (control.form !== second) throw new Error("Expected the explicit owner");
control.setAttribute("form", "first");
second.id = "first";
if (control.form !== first) throw new Error("Expected the first matching form");
testDocument.body.moveBefore(second, first);
if (control.form !== second) throw new Error("Expected the moved form");
control.removeAttribute("form");
if (control.form !== first) throw new Error("Expected the ancestor form again");
