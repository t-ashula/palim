import type { Node } from "../dom/nodes.js";
import {
  assignedSlotNodes,
  childNodes,
  Element,
  ShadowRoot,
  Text,
} from "../dom/nodes.js";
import { HTML_NAMESPACE } from "../namespaces.js";
import { firstStrongDirection } from "./bidi-class.js";

type Direction = "ltr" | "rtl";

const AUTO_DIRECTION_INPUT_TYPES = new Set([
  "hidden",
  "text",
  "search",
  "tel",
  "url",
  "email",
  "password",
  "submit",
  "reset",
  "button",
]);
const AUTO_DIRECTION_EXCLUDED_ELEMENTS = new Set([
  "bdi",
  "script",
  "style",
  "textarea",
]);

function directionAttribute(element: Element): Direction | "auto" | null {
  const value = element.getAttributeNS(null, "dir")?.toLowerCase();
  return value === "ltr" || value === "rtl" || value === "auto" ? value : null;
}

function isHTML(element: Element, name: string): boolean {
  return element.namespaceURI === HTML_NAMESPACE && element.localName === name;
}

function inputType(element: Element): string | null {
  return isHTML(element, "input") &&
    "type" in element &&
    typeof element.type === "string"
    ? element.type
    : null;
}

export function directionality(element: Element): Direction {
  let current: Element | null = element;
  while (current !== null) {
    const explicit = directionAttribute(current);
    if (explicit === "ltr" || explicit === "rtl") {
      return explicit;
    }
    if (explicit === "auto" || isHTML(current, "bdi")) {
      return autoDirectionality(current) ?? "ltr";
    }
    if (inputType(current) === "tel") {
      return "ltr";
    }
    const parent: Node | null = current.parentNode;
    current =
      parent instanceof ShadowRoot ? parent.host : current.parentElement;
  }
  return "ltr";
}

export function directionPresentationHint(element: Element): Direction | null {
  return directionAttribute(element) !== null ||
    isHTML(element, "bdi") ||
    inputType(element) === "tel"
    ? directionality(element)
    : null;
}

function autoDirectionality(element: Element): Direction | null {
  const type = inputType(element);
  if (
    (isHTML(element, "textarea") ||
      (type !== null && AUTO_DIRECTION_INPUT_TYPES.has(type))) &&
    "value" in element &&
    typeof element.value === "string"
  ) {
    const value = element.value;
    return value === "" ? null : (firstStrongDirection(value) ?? "ltr");
  }
  if (isHTML(element, "slot")) {
    const assigned = assignedSlotNodes(element);
    if (assigned.length !== 0) {
      for (const node of assigned) {
        const direction =
          node instanceof Text
            ? firstStrongDirection(node.data)
            : node instanceof Element && !excludesContainedText(node)
              ? containedDirection(node)
              : null;
        if (direction !== null) {
          return direction;
        }
      }
      return null;
    }
  }
  return containedDirection(element);
}

function excludesContainedText(element: Element): boolean {
  return (
    directionAttribute(element) !== null ||
    (element.namespaceURI === HTML_NAMESPACE &&
      AUTO_DIRECTION_EXCLUDED_ELEMENTS.has(element.localName))
  );
}

function containedDirection(element: Element): Direction | null {
  for (const node of childNodes(element)) {
    if (node instanceof Text) {
      const direction = firstStrongDirection(node.data);
      if (direction !== null) {
        return direction;
      }
    } else if (node instanceof Element && !excludesContainedText(node)) {
      if (isHTML(node, "slot")) {
        const root = node.getRootNode();
        if (root instanceof ShadowRoot) {
          return directionality(root.host);
        }
      }
      const direction = containedDirection(node);
      if (direction !== null) {
        return direction;
      }
    }
  }
  return null;
}
