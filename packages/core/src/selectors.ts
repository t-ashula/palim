import type {
  AttributeSelector,
  Combinator,
  ComplexSelector,
  CompoundSelector,
  CSSSelectorNamespaces,
  NamespaceConstraint,
  NthPseudoClass,
  SimpleSelector,
} from "@palim/css";
import { parseCSSSelectors } from "@palim/css";

import type { Attr, Document, DocumentFragment, Element, Node } from "./dom.js";
import type { NodeImplementation } from "./dom/node-implementation.js";
import {
  documentImplementation,
  elementImplementation,
  ShadowRootImplementation,
} from "./dom/node-implementation.js";
import {
  attributeNodes,
  childNodes,
  documentIsQuirks,
  ShadowRoot,
} from "./dom/nodes.js";
import { descendantElements } from "./dom/traversal.js";
import { DOMException } from "./dom-exception.js";
import { directionality } from "./html/directionality.js";
import { HTML_NAMESPACE, SVG_NAMESPACE } from "./namespaces.js";

const ASCII_WHITESPACE = /[\t\n\f\r ]+/;

type SelectorRoot = Document | DocumentFragment | Element;

const ASCII_INSENSITIVE_HTML_ATTRIBUTES = new Set([
  "accept",
  "autocomplete",
  "charset",
  "contenteditable",
  "crossorigin",
  "dir",
  "draggable",
  "enctype",
  "formenctype",
  "formmethod",
  "http-equiv",
  "kind",
  "method",
  "preload",
  "rel",
  "scope",
  "shape",
  "spellcheck",
  "target",
  "translate",
  "type",
  "wrap",
]);

export function querySelector(
  root: SelectorRoot,
  selectors: string,
): Element | null {
  const parsed = parseSelectors(selectors);
  for (const element of descendantElements(root)) {
    if (matchesSelectorList(element, parsed, root)) {
      return element;
    }
  }
  return null;
}

export function querySelectorAll(
  root: SelectorRoot,
  selectors: string,
): readonly Element[] {
  const parsed = parseSelectors(selectors);
  return descendantElements(root).filter((element) =>
    matchesSelectorList(element, parsed, root),
  );
}

export function matches(element: Element, selectors: string): boolean {
  return matchesSelectorList(element, parseSelectors(selectors), element);
}

export function matchesWithNamespaces(
  element: Element,
  selectors: string,
  namespaces: CSSSelectorNamespaces,
): boolean {
  return matchesSelectorList(
    element,
    parseSelectors(selectors, namespaces),
    element,
  );
}

export function closest(element: Element, selectors: string): Element | null {
  const parsed = parseSelectors(selectors);
  let candidate: Element | null = element;
  while (candidate !== null) {
    if (matchesSelectorList(candidate, parsed, element)) {
      return candidate;
    }
    candidate = parentElement(candidate);
  }
  return null;
}

function parseSelectors(
  input: string,
  namespaces?: CSSSelectorNamespaces,
): readonly ComplexSelector[] {
  try {
    return parseCSSSelectors(input, namespaces);
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }
    throw selectorSyntaxError();
  }
}

function matchesSelectorList(
  element: Element,
  selectors: readonly ComplexSelector[],
  scope: SelectorRoot,
): boolean {
  return selectors.some((selector) => matchesComplex(element, selector, scope));
}

function matchesComplex(
  element: Element,
  selector: ComplexSelector,
  scope: SelectorRoot,
): boolean {
  const matchAt = (candidate: Element, index: number): boolean => {
    const compound = selector.compounds[index];
    if (
      compound === undefined ||
      !matchesCompound(candidate, compound, scope)
    ) {
      return false;
    }
    if (index === 0) {
      return true;
    }
    const combinator = selector.combinators[index - 1];
    if (combinator === "child") {
      const parent = candidate.parentNode;
      if (parent?.nodeType === 1) {
        return matchAt(parent as Element, index - 1);
      }
      return (
        parent === scope &&
        index === 1 &&
        isVirtualScopeCompound(selector.compounds[0])
      );
    }
    if (combinator === "descendant") {
      let parent = candidate.parentNode;
      while (parent !== null) {
        if (parent.nodeType === 1 && matchAt(parent as Element, index - 1)) {
          return true;
        }
        if (
          parent === scope &&
          index === 1 &&
          isVirtualScopeCompound(selector.compounds[0])
        ) {
          return true;
        }
        parent = parent.parentNode;
      }
      return false;
    }
    if (combinator === "adjacent") {
      const sibling = previousElementSibling(candidate);
      return sibling !== null && matchAt(sibling, index - 1);
    }
    if (combinator === "sibling") {
      let sibling = previousElementSibling(candidate);
      while (sibling !== null) {
        if (matchAt(sibling, index - 1)) {
          return true;
        }
        sibling = previousElementSibling(sibling);
      }
    }
    return false;
  };
  return matchAt(element, selector.compounds.length - 1);
}

function matchesCompound(
  element: Element,
  compound: CompoundSelector,
  scope: SelectorRoot,
): boolean {
  return compound.selectors.every((selector) =>
    matchesSimpleSelector(element, selector, scope),
  );
}

function isVirtualScopeCompound(
  compound: CompoundSelector | undefined,
): boolean {
  return (
    compound?.selectors.length === 1 &&
    compound.selectors[0]?.kind === "pseudo-class" &&
    compound.selectors[0].name === "scope"
  );
}

function matchesSimpleSelector(
  element: Element,
  selector: SimpleSelector,
  scope: SelectorRoot,
): boolean {
  switch (selector.kind) {
    case "type":
      return (
        matchesNamespace(element, selector.namespace) &&
        namesEqual(element, element.localName, selector.name)
      );
    case "universal":
      return matchesNamespace(element, selector.namespace);
    case "id":
      return identifierEquals(
        element,
        attributeValue(element, "id"),
        selector.value,
      );
    case "class":
      return (attributeValue(element, "class") ?? "")
        .split(ASCII_WHITESPACE)
        .some((value) => identifierEquals(element, value, selector.value));
    case "attribute":
      return matchesAttribute(element, selector);
    case "pseudo-class":
      return matchesPlainPseudoClass(element, selector.name, scope);
    case "selector-pseudo-class": {
      if (selector.name === "host" || selector.name === "host-context") {
        return false;
      }
      const matched = matchesSelectorList(element, selector.selectors, scope);
      return selector.name === "not" ? !matched : matched;
    }
    case "relative-pseudo-class":
      return selector.selectors.some((relative) =>
        matchesRelativeSelector(element, relative, scope),
      );
    case "nth-pseudo-class":
      return matchesNth(element, selector, scope);
    case "language-pseudo-class":
      return matchesLanguage(element, selector.languages);
    case "direction-pseudo-class":
      return directionality(element) === selector.direction;
    case "pseudo-element":
      return false;
  }
}

function matchesRelativeSelector(
  anchor: Element,
  selector: ComplexSelector,
  scope: SelectorRoot,
): boolean {
  const root = treeRoot(anchor);
  const candidates = [anchor, ...descendantElements(root)];
  const matchAt = (candidate: Element, index: number): boolean => {
    const compound = selector.compounds[index];
    if (
      compound === undefined ||
      !matchesCompound(candidate, compound, scope)
    ) {
      return false;
    }
    if (index === 0) {
      return matchesLeadingRelation(anchor, candidate, selector.leading);
    }
    const combinator = selector.combinators[index - 1];
    if (combinator === "child") {
      const parent = parentElement(candidate);
      return parent !== null && matchAt(parent, index - 1);
    }
    if (combinator === "descendant") {
      let parent = parentElement(candidate);
      while (parent !== null) {
        if (matchAt(parent, index - 1)) {
          return true;
        }
        parent = parentElement(parent);
      }
      return false;
    }
    if (combinator === "adjacent") {
      const sibling = previousElementSibling(candidate);
      return sibling !== null && matchAt(sibling, index - 1);
    }
    if (combinator === "sibling") {
      let sibling = previousElementSibling(candidate);
      while (sibling !== null) {
        if (matchAt(sibling, index - 1)) {
          return true;
        }
        sibling = previousElementSibling(sibling);
      }
    }
    return false;
  };
  return candidates.some((candidate) =>
    matchAt(candidate, selector.compounds.length - 1),
  );
}

function matchesLeadingRelation(
  anchor: Element,
  candidate: Element,
  leading: Combinator | null,
): boolean {
  const relation = leading ?? "descendant";
  if (relation === "child") {
    return parentElement(candidate) === anchor;
  }
  if (relation === "descendant") {
    return isDescendant(candidate, anchor);
  }
  if (relation === "adjacent") {
    return nextElementSibling(anchor) === candidate;
  }
  let sibling = nextElementSibling(anchor);
  while (sibling !== null) {
    if (sibling === candidate) {
      return true;
    }
    sibling = nextElementSibling(sibling);
  }
  return false;
}

function matchesAttribute(
  element: Element,
  selector: AttributeSelector,
): boolean {
  const attribute = findAttribute(element, selector.name, selector.namespace);
  if (attribute === null) {
    return false;
  }
  if (selector.operator === null || selector.value === null) {
    return true;
  }

  const insensitive =
    selector.modifier === "i" ||
    (selector.modifier === null &&
      element.namespaceURI === HTML_NAMESPACE &&
      attribute.namespaceURI === null &&
      ASCII_INSENSITIVE_HTML_ATTRIBUTES.has(asciiLower(attribute.localName)));
  const actual = insensitive ? asciiLower(attribute.value) : attribute.value;
  const expected = insensitive ? asciiLower(selector.value) : selector.value;

  switch (selector.operator) {
    case "=":
      return actual === expected;
    case "~=":
      return (
        expected !== "" && actual.split(ASCII_WHITESPACE).includes(expected)
      );
    case "|=":
      return actual === expected || actual.startsWith(`${expected}-`);
    case "^=":
      return expected !== "" && actual.startsWith(expected);
    case "$=":
      return expected !== "" && actual.endsWith(expected);
    case "*=":
      return expected !== "" && actual.includes(expected);
  }
}

function matchesPlainPseudoClass(
  element: Element,
  name: string,
  scope: SelectorRoot,
): boolean {
  const siblings = elementSiblings(element);
  const typeSiblings = siblings.filter((candidate) =>
    sameType(candidate, element),
  );
  switch (name) {
    case "root":
      return element.ownerDocument?.documentElement === element;
    case "scope":
      return scope.nodeType === 9
        ? (scope as Document).documentElement === element
        : scope.nodeType === 1 && scope === element;
    case "empty":
      return !childNodes(element).some(
        (child) =>
          child.nodeType === 1 ||
          (child.nodeType === 3 &&
            !/^[\t\n\f\r ]*$/.test(child.textContent ?? "")),
      );
    case "first-child":
      return siblings[0] === element;
    case "last-child":
      return siblings.at(-1) === element;
    case "only-child":
      return siblings.length === 1;
    case "first-of-type":
      return typeSiblings[0] === element;
    case "last-of-type":
      return typeSiblings.at(-1) === element;
    case "only-of-type":
      return typeSiblings.length === 1;
    case "any-link":
    case "link":
      return isLink(element);
    case "visited":
      return false;
    case "enabled":
      return supportsDisabled(element) && !isDisabled(element);
    case "disabled":
      return supportsDisabled(element) && isDisabled(element);
    case "checked":
      return selectedOptionState(element) === "checked";
    case "unchecked":
      return selectedOptionState(element) === "unchecked";
    case "indeterminate":
      return selectedOptionState(element) === "indeterminate";
    case "required":
      return supportsRequired(element) && hasAttribute(element, "required");
    case "optional":
      return supportsRequired(element) && !hasAttribute(element, "required");
    case "read-write":
      return isReadWrite(element);
    case "read-only":
      return !isReadWrite(element);
    case "placeholder-shown":
      return (
        ["input", "textarea"].includes(asciiLower(element.localName)) &&
        hasAttribute(element, "placeholder") &&
        (attributeValue(element, "value") ?? "") === ""
      );
    case "default":
      return isDefaultOption(element);
    case "open":
      return (
        element.namespaceURI === HTML_NAMESPACE &&
        ["details", "dialog"].includes(asciiLower(element.localName)) &&
        hasAttribute(element, "open")
      );
    case "defined":
      return (
        element.namespaceURI !== HTML_NAMESPACE ||
        !element.localName.includes("-")
      );
    case "focus":
    case "focus-visible":
      return focusChainContains(element);
    case "focus-within":
      return focusWithinContains(element);
    case "active":
    case "autofill":
    case "buffering":
    case "fullscreen":
    case "host":
    case "hover":
    case "in-range":
    case "invalid":
    case "modal":
    case "muted":
    case "out-of-range":
    case "paused":
    case "picture-in-picture":
    case "playing":
    case "popover-open":
    case "seeking":
    case "stalled":
    case "target":
    case "user-invalid":
    case "user-valid":
    case "valid":
    case "volume-locked":
      return false;
    default:
      return false;
  }
}

function focusChainContains(element: Element): boolean {
  const document = element.ownerDocument;
  if (document === null) {
    return false;
  }
  const target = elementImplementation(element);
  let current = documentImplementation(document).focusedArea;
  while (current !== null) {
    if (current === target) {
      return true;
    }
    const root = implementationRoot(current);
    current = root instanceof ShadowRootImplementation ? root.host : null;
  }
  return false;
}

function focusWithinContains(element: Element): boolean {
  const document = element.ownerDocument;
  if (document === null) {
    return false;
  }
  const target = elementImplementation(element);
  let current: NodeImplementation | null =
    documentImplementation(document).focusedArea;
  while (current !== null) {
    if (current === target) {
      return true;
    }
    if (current.parent !== null) {
      current = current.parent;
    } else {
      current =
        current instanceof ShadowRootImplementation ? current.host : null;
    }
  }
  return false;
}

function implementationRoot(node: NodeImplementation): NodeImplementation {
  let root = node;
  while (root.parent !== null) {
    root = root.parent;
  }
  return root;
}

function matchesNth(
  element: Element,
  selector: NthPseudoClass,
  scope: SelectorRoot,
): boolean {
  let siblings = elementSiblings(element);
  if (selector.name === "nth-of-type" || selector.name === "nth-last-of-type") {
    siblings = siblings.filter((candidate) => sameType(candidate, element));
  } else if (selector.of !== null) {
    siblings = siblings.filter((candidate) =>
      matchesSelectorList(candidate, selector.of ?? [], scope),
    );
  }
  let index = siblings.indexOf(element) + 1;
  if (
    selector.name === "nth-last-child" ||
    selector.name === "nth-last-of-type"
  ) {
    index = siblings.length - index + 1;
  }
  if (index <= 0) {
    return false;
  }
  if (selector.a === 0) {
    return index === selector.b;
  }
  const n = (index - selector.b) / selector.a;
  return Number.isInteger(n) && n >= 0;
}

function matchesLanguage(element: Element, ranges: readonly string[]): boolean {
  const language = languageOf(element);
  return ranges.some((range) => matchesLanguageRange(language, range));
}

function matchesLanguageRange(language: string | null, range: string): boolean {
  if (range === "") {
    return language === null;
  }
  if (language === null) {
    return false;
  }
  const tag = canonicalLanguageTag(language);
  const normalizedRange = canonicalLanguageRange(range);
  if (tag === null || normalizedRange === null) {
    return false;
  }

  const tagSubtags = asciiLower(tag).split("-");
  const rangeSubtags = asciiLower(normalizedRange).split("-");
  if (rangeSubtags[0] !== "*" && rangeSubtags[0] !== tagSubtags[0]) {
    return false;
  }

  let rangeIndex = 1;
  let tagIndex = 1;
  while (rangeIndex < rangeSubtags.length) {
    const rangeSubtag = rangeSubtags[rangeIndex];
    if (rangeSubtag === "*") {
      rangeIndex += 1;
      continue;
    }
    const tagSubtag = tagSubtags[tagIndex];
    if (tagSubtag === undefined) {
      return false;
    }
    if (rangeSubtag === tagSubtag) {
      rangeIndex += 1;
      tagIndex += 1;
      continue;
    }
    if (tagSubtag.length === 1) {
      return false;
    }
    tagIndex += 1;
  }
  return true;
}

function canonicalLanguageTag(language: string): string | null {
  try {
    return Intl.getCanonicalLocales(language)[0] ?? null;
  } catch {
    return null;
  }
}

function canonicalLanguageRange(range: string): string | null {
  if (!range.includes("*")) {
    return canonicalLanguageTag(range);
  }
  if (range !== "*" && !range.startsWith("*-")) {
    return null;
  }
  const canonical = canonicalLanguageTag(`und${range.slice(1)}`);
  if (canonical === null) {
    return null;
  }
  const subtags = canonical.split("-");
  subtags[0] = "*";
  return subtags.join("-");
}

function languageOf(element: Element): string | null {
  let current: Element | null = element;
  while (current !== null) {
    const language = attributeValue(current, "lang");
    if (language !== null) {
      return language === "" ? null : language;
    }
    const xmlLanguage = attributeNodes(current).find(
      (attribute) =>
        attribute.prefix === "xml" && attribute.localName === "lang",
    );
    if (xmlLanguage !== undefined) {
      return xmlLanguage.value === "" ? null : xmlLanguage.value;
    }
    const parent: Node | null = current.parentNode;
    current =
      parent instanceof ShadowRoot ? parent.host : parentElement(current);
  }
  const document = element.ownerDocument;
  if (document === null) {
    return null;
  }
  const implementation = documentImplementation(document);
  return (
    implementation.pragmaDefaultLanguage ??
    implementation.transportDefaultLanguage
  );
}

function findAttribute(
  element: Element,
  name: string,
  namespace: NamespaceConstraint,
): Attr | null {
  for (const attribute of attributeNodes(element)) {
    const namespaceMatches =
      namespace === "any" ||
      namespace === "unspecified" ||
      attribute.namespaceURI === null;
    if (!namespaceMatches) {
      continue;
    }
    const actualName = attribute.localName;
    const nameMatches =
      element.namespaceURI === HTML_NAMESPACE && attribute.namespaceURI === null
        ? asciiLower(actualName) === asciiLower(name)
        : actualName === name;
    if (nameMatches) {
      return attribute;
    }
  }
  return null;
}

function attributeValue(element: Element, name: string): string | null {
  return findAttribute(element, name, "none")?.value ?? null;
}

function hasAttribute(element: Element, name: string): boolean {
  return findAttribute(element, name, "none") !== null;
}

function namesEqual(
  element: Element,
  actual: string,
  expected: string,
): boolean {
  return element.namespaceURI === HTML_NAMESPACE
    ? asciiLower(actual) === asciiLower(expected)
    : actual === expected;
}

function identifierEquals(
  element: Element,
  actual: string | null,
  expected: string,
): boolean {
  if (actual === null) {
    return false;
  }
  return element.ownerDocument !== null &&
    documentIsQuirks(element.ownerDocument)
    ? asciiLower(actual) === asciiLower(expected)
    : actual === expected;
}

function matchesNamespace(
  element: Element,
  namespace: NamespaceConstraint,
): boolean {
  if (namespace === "none") {
    return element.namespaceURI === null;
  }
  if (namespace === "any" || namespace === "unspecified") {
    return true;
  }
  return element.namespaceURI === namespace.uri;
}

function isLink(element: Element): boolean {
  if (
    element.namespaceURI === HTML_NAMESPACE &&
    ["a", "area"].includes(asciiLower(element.localName))
  ) {
    return hasAttribute(element, "href");
  }
  return (
    element.namespaceURI === SVG_NAMESPACE &&
    element.localName === "a" &&
    hasAttribute(element, "href")
  );
}

let customElementDisabledState: (element: Element) => boolean | null = () =>
  null;

export function setCustomElementDisabledStateProvider(
  provider: (element: Element) => boolean | null,
): void {
  customElementDisabledState = provider;
}

function supportsDisabled(element: Element): boolean {
  return (
    customElementDisabledState(element) !== null ||
    (element.namespaceURI === HTML_NAMESPACE &&
      [
        "button",
        "fieldset",
        "input",
        "optgroup",
        "option",
        "select",
        "textarea",
      ].includes(asciiLower(element.localName)))
  );
}

function isDisabled(element: Element): boolean {
  const customState = customElementDisabledState(element);
  if (customState !== null) {
    return customState;
  }
  if (hasAttribute(element, "disabled")) {
    return true;
  }
  const name = asciiLower(element.localName);
  if (["button", "fieldset", "input", "select", "textarea"].includes(name)) {
    return isDisabledByFieldset(element);
  }
  if (name === "option" && isOptionDisabledByOptgroup(element)) {
    return true;
  }
  const select = nearestAncestorSelect(element);
  return select !== null && isDisabled(select);
}

function isDisabledByFieldset(element: Element): boolean {
  let ancestor = parentElement(element);
  while (ancestor !== null) {
    if (
      ancestor.namespaceURI === HTML_NAMESPACE &&
      asciiLower(ancestor.localName) === "fieldset" &&
      hasAttribute(ancestor, "disabled")
    ) {
      const firstLegend = elementChildren(ancestor).find(
        (child) =>
          child.namespaceURI === HTML_NAMESPACE &&
          asciiLower(child.localName) === "legend",
      );
      if (firstLegend === undefined || !isDescendant(element, firstLegend)) {
        return true;
      }
    }
    ancestor = parentElement(ancestor);
  }
  return false;
}

function isOptionDisabledByOptgroup(element: Element): boolean {
  let ancestor = parentElement(element);
  while (ancestor !== null) {
    if (ancestor.namespaceURI === HTML_NAMESPACE) {
      const name = asciiLower(ancestor.localName);
      if (["select", "hr", "datalist", "option"].includes(name)) {
        return false;
      }
      if (name === "optgroup") {
        return hasAttribute(ancestor, "disabled");
      }
    }
    ancestor = parentElement(ancestor);
  }
  return false;
}

function nearestAncestorSelect(element: Element): Element | null {
  let ancestorOptgroup: Element | null = null;
  let ancestor = parentElement(element);
  while (ancestor !== null) {
    if (ancestor.namespaceURI === HTML_NAMESPACE) {
      const name = asciiLower(ancestor.localName);
      if (["datalist", "hr", "option"].includes(name)) {
        return null;
      }
      if (name === "optgroup") {
        if (ancestorOptgroup !== null) {
          return null;
        }
        ancestorOptgroup = ancestor;
      }
      if (name === "select") {
        return ancestor;
      }
    }
    ancestor = parentElement(ancestor);
  }
  return null;
}

function supportsRequired(element: Element): boolean {
  return (
    element.namespaceURI === HTML_NAMESPACE &&
    ["input", "select", "textarea"].includes(asciiLower(element.localName))
  );
}

type SelectedOptionState = "checked" | "unchecked" | "indeterminate";

function selectedOptionState(element: Element): SelectedOptionState | null {
  if (element.namespaceURI !== HTML_NAMESPACE) {
    return null;
  }
  const name = asciiLower(element.localName);
  if (name === "option") {
    if (!hasAncestor(element, "select")) {
      return null;
    }
    return booleanProperty(element, "selected") ? "checked" : "unchecked";
  }
  if (name === "progress") {
    return hasAttribute(element, "value") ? null : "indeterminate";
  }
  if (name !== "input") {
    return null;
  }
  const type = asciiLower(attributeValue(element, "type") ?? "text");
  if (type !== "checkbox" && type !== "radio") {
    return null;
  }
  if (type === "checkbox" && booleanProperty(element, "indeterminate")) {
    return "indeterminate";
  }
  if (booleanProperty(element, "checked")) {
    return "checked";
  }
  if (type === "checkbox" || radioGroupHasCheckedElement(element)) {
    return "unchecked";
  }
  return "indeterminate";
}

function isDefaultOption(element: Element): boolean {
  const name = asciiLower(element.localName);
  if (name === "option") {
    return hasAttribute(element, "selected");
  }
  if (name !== "input") {
    return false;
  }
  const type = asciiLower(attributeValue(element, "type") ?? "text");
  return (
    ["checkbox", "radio"].includes(type) && hasAttribute(element, "checked")
  );
}

function radioGroupHasCheckedElement(element: Element): boolean {
  const root = treeRoot(element);
  const name = attributeValue(element, "name") ?? "";
  const form = objectProperty(element, "form");
  const candidates = [
    ...(root.nodeType === 1 ? [root as Element] : []),
    ...descendantElements(root),
  ];
  return candidates.some(
    (candidate) =>
      candidate !== element &&
      candidate.namespaceURI === HTML_NAMESPACE &&
      asciiLower(candidate.localName) === "input" &&
      asciiLower(attributeValue(candidate, "type") ?? "text") === "radio" &&
      (attributeValue(candidate, "name") ?? "") === name &&
      objectProperty(candidate, "form") === form &&
      booleanProperty(candidate, "checked"),
  );
}

function hasAncestor(element: Element, localName: string): boolean {
  let ancestor = parentElement(element);
  while (ancestor !== null) {
    if (
      ancestor.namespaceURI === HTML_NAMESPACE &&
      asciiLower(ancestor.localName) === localName
    ) {
      return true;
    }
    ancestor = parentElement(ancestor);
  }
  return false;
}

function booleanProperty(element: Element, name: string): boolean {
  return objectProperty(element, name) === true;
}

function objectProperty(element: Element, name: string): unknown {
  return (element as unknown as Record<string, unknown>)[name];
}

function isReadWrite(element: Element): boolean {
  const contentEditable = asciiLower(
    attributeValue(element, "contenteditable") ?? "",
  );
  if (contentEditable === "" || contentEditable === "true") {
    if (hasAttribute(element, "contenteditable")) {
      return true;
    }
  }
  const name = asciiLower(element.localName);
  return (
    ["input", "textarea"].includes(name) &&
    !isDisabled(element) &&
    !hasAttribute(element, "readonly")
  );
}

function sameType(left: Element, right: Element): boolean {
  return (
    left.namespaceURI === right.namespaceURI &&
    left.localName === right.localName
  );
}

function elementChildren(node: Node): Element[] {
  return childNodes(node).filter(
    (child): child is Element => child.nodeType === 1,
  );
}

function elementSiblings(element: Element): Element[] {
  const parent = element.parentNode;
  return parent === null ? [element] : elementChildren(parent);
}

function parentElement(element: Element): Element | null {
  return element.parentNode?.nodeType === 1
    ? (element.parentNode as Element)
    : null;
}

function previousElementSibling(element: Element): Element | null {
  const siblings = elementSiblings(element);
  const index = siblings.indexOf(element);
  return index > 0 ? (siblings[index - 1] ?? null) : null;
}

function nextElementSibling(element: Element): Element | null {
  const siblings = elementSiblings(element);
  const index = siblings.indexOf(element);
  return index < 0 ? null : (siblings[index + 1] ?? null);
}

function isDescendant(element: Element, ancestor: Element): boolean {
  let parent = parentElement(element);
  while (parent !== null) {
    if (parent === ancestor) {
      return true;
    }
    parent = parentElement(parent);
  }
  return false;
}

function treeRoot(node: Node): Node {
  let root = node;
  while (root.parentNode !== null) {
    root = root.parentNode;
  }
  return root;
}

function asciiLower(value: string): string {
  return value.replace(/[A-Z]/g, (character) => character.toLowerCase());
}

function selectorSyntaxError(): DOMException {
  return new DOMException("The selector is invalid.", "SyntaxError");
}
