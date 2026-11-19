const host = testDocument.querySelector("div");
const shadowRoot = host.attachShadow({ mode: "open", clonable: true });
shadowRoot.append(testDocument.createElement("span"));

const clone = host.cloneNode(true);

if (shadowRoot.clonable !== true) {
  throw new Error("ShadowRoot.clonable was not exposed");
}
if (clone.shadowRoot === null || clone.shadowRoot.clonable !== true) {
  throw new Error("cloneNode did not copy the clonable ShadowRoot");
}
if (clone.shadowRoot.firstElementChild?.localName !== "span") {
  throw new Error("cloneNode did not copy the ShadowRoot subtree");
}
