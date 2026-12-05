import type { CSSCascadeCandidate, CSSComputedValues } from "@palim/css";
import {
  computeCSSValues,
  cssSelectorSpecificity,
  parseCSSPseudoElement,
  selectCSSCascadeCandidate,
  splitCSSPseudoSelector,
} from "@palim/css";

import type { CSSRule } from "../cssom/index.js";
import {
  CSSLayerBlockRule,
  CSSMediaRule,
  CSSNamespaceRule,
  CSSStyleRule,
  styleSheetSetOrder,
} from "../cssom/index.js";
import type { Element } from "../dom/nodes.js";
import { Document as DOMDocument, ShadowRoot } from "../dom/nodes.js";
import { directionPresentationHint } from "../html/directionality.js";
import { matchesWithNamespaces } from "../selectors.js";
import { URL } from "../url/index.js";

interface Declaration {
  readonly name: string;
  readonly value: string;
  readonly important: boolean;
}

interface StyleRule {
  readonly selectors: readonly string[];
  readonly namespaces?: ReadonlyMap<string, string>;
  readonly declarations: readonly Declaration[];
  readonly order: number;
}

const BLOCK_ELEMENT_NAMES = [
  "address",
  "article",
  "aside",
  "blockquote",
  "body",
  "div",
  "dl",
  "fieldset",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "html",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "ul",
];

const HIDDEN_ELEMENT_NAMES = ["head", "link", "meta", "script", "style"];
const USER_AGENT_STYLE_RULES: readonly StyleRule[] = [
  {
    selectors: ["*"],
    declarations: [{ name: "display", value: "inline", important: false }],
    order: 0,
  },
  {
    selectors: BLOCK_ELEMENT_NAMES,
    declarations: [{ name: "display", value: "block", important: false }],
    order: 1,
  },
  {
    selectors: HIDDEN_ELEMENT_NAMES,
    declarations: [{ name: "display", value: "none", important: false }],
    order: 2,
  },
  {
    selectors: ["pre"],
    declarations: [
      {
        name: "white-space-collapse",
        value: "preserve",
        important: false,
      },
      { name: "text-wrap-mode", value: "nowrap", important: false },
    ],
    order: 3,
  },
];

export function computedStyle(
  element: Element,
  pseudoElement: string | null = null,
): CSSComputedValues {
  if (!element.isConnected) {
    return Object.freeze({}) as CSSComputedValues;
  }
  const pseudo = parseCSSPseudoElement(pseudoElement);
  if (pseudo === undefined) {
    return Object.freeze({}) as CSSComputedValues;
  }
  const parentStyle = parentComputedStyle(element, pseudo);
  const candidates = new Map<string, CSSCascadeCandidate>();
  const direction = pseudo === null ? directionPresentationHint(element) : null;
  if (direction !== null) {
    candidates.set("direction", {
      name: "direction",
      value: direction,
      important: false,
      origin: 1,
      specificity: [0, 0, 0],
      order: -1,
    });
  }
  let order = 0;
  for (const rule of userAgentStyleRules(pseudo)) {
    for (const selector of rule.selectors) {
      if (!selectorMatches(element, selector, rule.namespaces, pseudo)) {
        continue;
      }
      for (const declaration of rule.declarations) {
        selectCSSCascadeCandidate(candidates, {
          ...declaration,
          origin: 0,
          specificity: cssSelectorSpecificity(selector),
          order: rule.order,
        });
      }
    }
    order += 1;
  }
  const root = element.getRootNode();
  if (root instanceof DOMDocument || root instanceof ShadowRoot) {
    for (const rule of rootRules(root)) {
      for (const selector of rule.selectors) {
        if (!selectorMatches(element, selector, rule.namespaces, pseudo)) {
          continue;
        }
        const specificity = cssSelectorSpecificity(selector);
        for (const declaration of rule.declarations) {
          selectCSSCascadeCandidate(candidates, {
            ...declaration,
            origin: 1,
            specificity,
            order: rule.order,
          });
        }
      }
    }
  }
  if (pseudo === null) {
    for (const declaration of declarationsForElement(element)) {
      selectCSSCascadeCandidate(candidates, {
        ...declaration,
        origin: 2,
        specificity: [1, 0, 0],
        order,
      });
      order += 1;
    }
  }
  const values = { ...computeCSSValues(candidates, parentStyle) };
  if (
    pseudo !== null &&
    parentStyle?.display === "flex" &&
    values.display === "inline"
  ) {
    values.display = "block";
  }
  return Object.freeze(values);
}

function declarationsForElement(element: Element): readonly Declaration[] {
  const style = "style" in element ? element.style : undefined;
  if (
    style === undefined ||
    typeof style !== "object" ||
    style === null ||
    !("length" in style) ||
    !("item" in style) ||
    !("getPropertyValue" in style) ||
    !("getPropertyPriority" in style)
  ) {
    return [];
  }
  const declaration = style as {
    readonly length: number;
    readonly item: (index: number) => string;
    readonly getPropertyValue: (name: string) => string;
    readonly getPropertyPriority: (name: string) => string;
  };
  const declarations: Declaration[] = [];
  for (let index = 0; index < declaration.length; index += 1) {
    const name = declaration.item(index);
    if (name === "") {
      continue;
    }
    declarations.push({
      name,
      value: resolveCSSURLs(
        declaration.getPropertyValue(name),
        element.baseURI,
      ),
      important: declaration.getPropertyPriority(name) === "important",
    });
  }
  return declarations;
}

function userAgentStyleRules(pseudo: string | null): readonly StyleRule[] {
  return pseudo === null
    ? USER_AGENT_STYLE_RULES
    : [
        {
          selectors: [`*${pseudo}`],
          declarations: [
            { name: "display", value: "inline", important: false },
          ],
          order: 0,
        },
      ];
}

function parentComputedStyle(
  element: Element,
  pseudo: string | null,
): CSSComputedValues | null {
  if (pseudo !== null) {
    return computedStyle(element);
  }
  if (element.assignedSlot !== null) {
    return computedStyle(element.assignedSlot);
  }
  if (element.parentElement !== null) {
    return computedStyle(element.parentElement);
  }
  const root = element.getRootNode();
  return root instanceof ShadowRoot ? computedStyle(root.host) : null;
}

function selectorMatches(
  element: Element,
  selector: string,
  namespaces: ReadonlyMap<string, string> | undefined,
  pseudo: string | null,
): boolean {
  if (pseudo === null) {
    try {
      return matchesWithNamespaces(element, selector, namespaces ?? new Map());
    } catch {
      return false;
    }
  }
  const parsed = splitCSSPseudoSelector(selector);
  if (parsed.pseudo !== pseudo) {
    return false;
  }
  try {
    return matchesWithNamespaces(
      element,
      parsed.elementSelector,
      namespaces ?? new Map(),
    );
  } catch {
    return false;
  }
}

function rootRules(root: DOMDocument | ShadowRoot): readonly StyleRule[] {
  const rules: StyleRule[] = [];
  let order = 0;
  const treeSheets = [...root.styleSheets];
  const preferredTitle = treeSheets
    .filter((sheet) => sheet.title !== null)
    .sort((left, right) => styleSheetSetOrder(left) - styleSheetSetOrder(right))
    .at(0)?.title;
  const activeTreeSheets = treeSheets.filter(
    (sheet) =>
      sheet.title === null ||
      preferredTitle === undefined ||
      sheet.title === preferredTitle,
  );
  for (const sheet of [...activeTreeSheets, ...root.adoptedStyleSheets]) {
    if (sheet.disabled) {
      continue;
    }
    const namespaces = styleSheetNamespaces(sheet.rulesForStyleComputation());
    for (const cssRule of descendantStyleRules(
      sheet.rulesForStyleComputation(),
    )) {
      const selectors = cssRule.selectorText
        .split(",")
        .map((selector) => selector.trim())
        .filter(Boolean);
      const declarations = declarationsForStyleRule(cssRule);
      if (selectors.length > 0) {
        rules.push({ selectors, namespaces, declarations, order });
      }
      order += 1;
    }
  }
  return rules;
}

function styleSheetNamespaces(rules: Iterable<CSSRule>): Map<string, string> {
  const namespaces = new Map<string, string>();
  for (const rule of rules) {
    if (rule instanceof CSSNamespaceRule) {
      namespaces.set(rule.prefix, rule.namespaceURI);
    }
  }
  return namespaces;
}

function descendantStyleRules(
  rules: Iterable<CSSRule>,
): readonly CSSStyleRule[] {
  const result: CSSStyleRule[] = [];
  for (const rule of rules) {
    if (rule instanceof CSSStyleRule) {
      result.push(rule);
    } else if (rule instanceof CSSLayerBlockRule) {
      result.push(...descendantStyleRules(rule.cssRules));
    } else if (
      rule instanceof CSSMediaRule &&
      mediaConditionApplies(rule.conditionText)
    ) {
      result.push(...descendantStyleRules(rule.cssRules));
    }
  }
  return result;
}

function mediaConditionApplies(condition: string): boolean {
  return condition.split(",").some((query) => {
    const normalized = query.trim().toLowerCase();
    return normalized === "all" || normalized === "screen";
  });
}

function declarationsForStyleRule(rule: CSSStyleRule): readonly Declaration[] {
  const declarations: Declaration[] = [];
  for (let index = 0; index < rule.style.length; index += 1) {
    const name = rule.style.item(index);
    if (name === "") {
      continue;
    }
    const value = resolveCSSURLs(
      rule.style.getPropertyValue(name),
      rule.parentStyleSheet?.baseURL ?? null,
    );
    declarations.push({
      name:
        name === "background" && isColorValue(value)
          ? "background-color"
          : name,
      value,
      important: rule.style.getPropertyPriority(name) === "important",
    });
  }
  return declarations;
}

function isColorValue(value: string): boolean {
  return /^(?:transparent|black|white|red|green|blue|#[0-9a-f]{3}|#[0-9a-f]{6})$/u.test(
    value,
  );
}

function resolveCSSURLs(value: string, baseURL: string | null): string {
  if (baseURL === null) {
    return value;
  }
  return value.replace(
    /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s][^)]*))\s*\)/giu,
    (
      match,
      doubleQuoted: string | undefined,
      singleQuoted: string | undefined,
      unquoted: string | undefined,
    ) => {
      const url = doubleQuoted ?? singleQuoted ?? unquoted?.trim();
      if (url === undefined || url === "") {
        return match;
      }
      try {
        return `url(${JSON.stringify(new URL(url, baseURL).href)})`;
      } catch {
        return match;
      }
    },
  );
}
