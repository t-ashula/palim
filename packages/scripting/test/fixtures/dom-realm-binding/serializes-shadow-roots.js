const host = testDocument.querySelector("div");
const shadowRoot = host.attachShadow({
  mode: "closed",
  delegatesFocus: true,
  serializable: true,
  clonable: true,
});
shadowRoot.innerHTML = "<slot></slot>";
host.innerHTML = "<span></span>";

if (!shadowRoot.serializable) {
  throw new Error("ShadowRoot.serializable was not exposed");
}
if (host.getHTML() !== "<span></span>") {
  throw new Error("getHTML default did not match innerHTML");
}
const expected =
  '<template shadowrootmode="closed" shadowrootdelegatesfocus="" ' +
  'shadowrootserializable="" shadowrootclonable=""><slot></slot></template>' +
  "<span></span>";
if (host.getHTML({ serializableShadowRoots: true }) !== expected) {
  throw new Error("serializable ShadowRoot was not serialized");
}
if (host.getHTML({ shadowRoots: [shadowRoot] }) !== expected) {
  throw new Error("selected ShadowRoot was not serialized");
}
if (shadowRoot.getHTML() !== "<slot></slot>") {
  throw new Error("ShadowRoot.getHTML did not serialize its children");
}

let invalidReceiver;
try {
  Element.prototype.getHTML.call({});
} catch (error) {
  invalidReceiver = error;
}
if (!(invalidReceiver instanceof TypeError)) {
  throw new Error("invalid getHTML receiver did not throw a TypeError");
}

let invalidRoot;
try {
  host.getHTML({ shadowRoots: [{}] });
} catch (error) {
  invalidRoot = error;
}
if (!(invalidRoot instanceof TypeError)) {
  throw new Error("invalid shadowRoots entry did not throw a TypeError");
}
