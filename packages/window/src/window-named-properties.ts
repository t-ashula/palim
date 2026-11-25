import type {
  Document,
  DocumentImplementation,
  Element,
  HTMLCollection,
} from "@palim/core";
import {
  createHTMLCollection,
  descendantElements,
  documentImplementation,
  HTML_NAMESPACE,
  HTMLIFrameElement,
} from "@palim/core";

import type { Window } from "./window.js";

const WINDOW_NAMED_ELEMENT_LOCAL_NAMES = new Set([
  "embed",
  "form",
  "iframe",
  "img",
  "object",
]);

const WINDOW_NAMED_ITEM_COLLECTIONS = new WeakMap<
  DocumentImplementation,
  Map<string, HTMLCollection<Element, Element>>
>();
const WINDOW_NAMED_PROPERTY_NAMES = new WeakMap<
  DocumentImplementation,
  { readonly version: number; readonly names: readonly string[] }
>();

export function windowChildFrames(window: Window): readonly object[] {
  return descendantElements(window.document).flatMap((element) => {
    if (!(element instanceof HTMLIFrameElement)) {
      return [];
    }
    const child = element.contentWindow;
    return child === null ? [] : [child];
  });
}

export function windowNamedPropertyNames(window: Window): readonly string[] {
  const document = window.document;
  const implementation = documentImplementation(document);
  const cached = WINDOW_NAMED_PROPERTY_NAMES.get(implementation);
  if (cached?.version === implementation.namedPropertyVersion) {
    return cached.names;
  }
  const names: string[] = [];
  for (const element of descendantElements(document)) {
    const id = element.getAttributeNS(null, "id");
    if (id !== null && id !== "" && !names.includes(id)) {
      names.push(id);
    }
    if (!isWindowNamedElement(element)) {
      continue;
    }
    const name = element.getAttributeNS(null, "name");
    if (name !== null && name !== "" && !names.includes(name)) {
      names.push(name);
    }
  }
  const result = Object.freeze(names);
  WINDOW_NAMED_PROPERTY_NAMES.set(implementation, {
    version: implementation.namedPropertyVersion,
    names: result,
  });
  return result;
}

export function windowNamedPropertyValue(
  window: Window,
  name: string,
): object | null | undefined {
  const document = window.document;
  const elements = windowNamedElements(document, name);
  for (const element of elements) {
    if (
      element instanceof HTMLIFrameElement &&
      element.getAttributeNS(null, "name") === name &&
      element.contentWindow !== null
    ) {
      return element.contentWindow;
    }
  }
  if (elements.length === 0) {
    return undefined;
  }
  if (elements.length === 1) {
    return elements[0];
  }
  const implementation = documentImplementation(document);
  let collections = WINDOW_NAMED_ITEM_COLLECTIONS.get(implementation);
  if (collections === undefined) {
    collections = new Map();
    WINDOW_NAMED_ITEM_COLLECTIONS.set(implementation, collections);
  }
  let collection = collections.get(name);
  if (collection === undefined) {
    collection = createHTMLCollection(() =>
      windowNamedElements(document, name),
    );
    collections.set(name, collection);
  }
  return collection;
}

function windowNamedElements(document: Document, name: string): Element[] {
  return descendantElements(document).filter(
    (element) =>
      element.getAttributeNS(null, "id") === name ||
      (isWindowNamedElement(element) &&
        element.getAttributeNS(null, "name") === name),
  );
}

function isWindowNamedElement(element: Element): boolean {
  return (
    element.namespaceURI === HTML_NAMESPACE &&
    WINDOW_NAMED_ELEMENT_LOCAL_NAMES.has(element.localName)
  );
}
