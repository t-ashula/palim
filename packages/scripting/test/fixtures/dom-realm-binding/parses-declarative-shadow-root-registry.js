testDocument.body.setHTMLUnsafe(`
  <div id="default">
    <template shadowrootmode="open"><span></span></template>
  </div>
  <div id="null">
    <template shadowrootmode="open" shadowrootcustomelementregistry>
      <span></span>
    </template>
  </div>
`);

const defaultRoot = testDocument.querySelector("#default").shadowRoot;
const nullRoot = testDocument.querySelector("#null").shadowRoot;

if (defaultRoot.customElementRegistry !== customElements) {
  throw new Error("declarative ShadowRoot did not use the global registry");
}
if (defaultRoot.firstElementChild.customElementRegistry !== customElements) {
  throw new Error("shadow child did not use the global registry");
}
if (nullRoot.customElementRegistry !== null) {
  throw new Error("declarative ShadowRoot did not use the null registry");
}
if (nullRoot.firstElementChild.customElementRegistry !== null) {
  throw new Error("shadow child did not use the null registry");
}
