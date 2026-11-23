const target = testDocument.getElementById("target");
if (target.innerText !== "before child") {
  throw new Error("HTMLElement.innerText getter is invalid");
}
if (!Object.prototype.hasOwnProperty.call(HTMLElement.prototype, "innerText")) {
  throw new Error("HTMLElement.prototype does not expose innerText");
}
if (!Object.prototype.hasOwnProperty.call(HTMLElement.prototype, "outerText")) {
  throw new Error("HTMLElement.prototype does not expose outerText");
}

target.innerText = null;
if (target.textContent !== "") {
  throw new Error("HTMLElement.innerText does not treat null as empty");
}

target.innerText = {
  toString() {
    return "after\nline";
  },
};
if (
  target.textContent !== "afterline" ||
  target.children.length !== 1 ||
  target.children[0].localName !== "br"
) {
  throw new Error("HTMLElement.innerText setter is invalid");
}

const detached = testDocument.createElement("div");
let outerTextError;
try {
  detached.outerText = "replacement";
} catch (error) {
  outerTextError = error;
}
if (
  outerTextError === undefined ||
  outerTextError.name !== "NoModificationAllowedError"
) {
  throw new Error("HTMLElement.outerText exception is invalid");
}
