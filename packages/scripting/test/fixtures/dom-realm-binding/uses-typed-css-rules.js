const sheet = testDocument.querySelector("style").sheet;
const namespaceRule = sheet.cssRules[0];
const fontFaceRule = sheet.cssRules[1];
const pageRule = sheet.cssRules[2];
const keyframesRule = sheet.cssRules[3];
const supportsRule = sheet.cssRules[4];
const containerRule = sheet.cssRules[5];
const scopeRule = sheet.cssRules[6];
const layerBlockRule = sheet.cssRules[7];
const layerStatementRule = sheet.cssRules[8];

if (
  !(namespaceRule instanceof CSSNamespaceRule) ||
  namespaceRule.namespaceURI !== "http://www.w3.org/2000/svg" ||
  namespaceRule.prefix !== "svg" ||
  namespaceRule.type !== CSSRule.NAMESPACE_RULE
) {
  throw new Error("namespace rule binding is invalid");
}

if (
  !(fontFaceRule instanceof CSSFontFaceRule) ||
  !(fontFaceRule.style instanceof CSSStyleDeclaration) ||
  fontFaceRule.style.getPropertyValue("font-family") !== "test"
) {
  throw new Error("font face rule binding is invalid");
}

if (
  !(pageRule instanceof CSSPageRule) ||
  pageRule.selectorText !== ":first" ||
  !(pageRule.style instanceof CSSStyleDeclaration)
) {
  throw new Error("page rule binding is invalid");
}

if (
  !(keyframesRule instanceof CSSKeyframesRule) ||
  keyframesRule.name !== "fade" ||
  keyframesRule.cssRules.length !== 2 ||
  keyframesRule[0] !== keyframesRule.cssRules[0] ||
  !(keyframesRule.cssRules[0] instanceof CSSKeyframeRule) ||
  keyframesRule.cssRules[0].keyText !== "0%" ||
  !(keyframesRule.cssRules[0].style instanceof CSSStyleDeclaration)
) {
  throw new Error("keyframes rule binding is invalid");
}

keyframesRule.appendRule("25% { opacity: 0.25 }");
if (keyframesRule.findRule("25%") !== keyframesRule.cssRules[2]) {
  throw new Error("keyframes append or find binding is invalid");
}
keyframesRule.deleteRule("25%");
if (keyframesRule.findRule("25%") !== null) {
  throw new Error("keyframes delete binding is invalid");
}
keyframesRule.cssRules[0].style = "opacity: 0.5";
if (keyframesRule.cssRules[0].style.getPropertyValue("opacity") !== "0.5") {
  throw new Error("keyframe style forwarding is invalid");
}

if (
  !(supportsRule instanceof CSSSupportsRule) ||
  supportsRule.type !== CSSRule.SUPPORTS_RULE ||
  !(containerRule instanceof CSSContainerRule) ||
  !(scopeRule instanceof CSSScopeRule) ||
  !(layerBlockRule instanceof CSSLayerBlockRule) ||
  !(layerStatementRule instanceof CSSLayerStatementRule)
) {
  throw new Error("conditional or layer rule binding is invalid");
}
