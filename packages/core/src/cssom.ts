import { tokenizeCSS } from "./css-syntax.js";
import { bindDOMInterface } from "./dom/binding.js";
import type { Document, Element, ShadowRoot } from "./dom/nodes.js";
import { setStyleSheetsProvider } from "./dom/nodes.js";
import { DOMException } from "./dom-exception.js";
import type { CSSStyleProperties } from "./html-elements.js";
import {
  createCSSStyleProperties,
  setHTMLLinkStyleSheetProvider,
  setHTMLStyleSheetProvider,
} from "./html-elements.js";

const STYLE_SHEETS = new WeakMap<Element, CSSStyleSheet>();
const STYLE_SHEET_LISTS = new WeakMap<Document | ShadowRoot, StyleSheetList>();

export function containsTopLevelImportRule(source: string): boolean {
  let blockDepth = 0;
  for (const token of tokenizeCSS(source)) {
    if (token.type === "open-curly") {
      blockDepth += 1;
    } else if (token.type === "close-curly") {
      blockDepth = Math.max(0, blockDepth - 1);
    } else if (
      blockDepth === 0 &&
      token.type === "at-keyword" &&
      token.value.toLowerCase() === "import"
    ) {
      return true;
    }
  }
  return false;
}

export class CSSRule {
  static readonly STYLE_RULE = 1;
  static readonly IMPORT_RULE = 3;
  static readonly MEDIA_RULE = 4;

  readonly STYLE_RULE = 1;
  readonly IMPORT_RULE = 3;
  readonly MEDIA_RULE = 4;
  readonly parentRule: CSSRule | null = null;
  readonly type: number = CSSRule.STYLE_RULE;
  #parentStyleSheet: CSSStyleSheet | null;

  constructor(
    private ruleText: string,
    parentStyleSheet: CSSStyleSheet | null = null,
    parentRule: CSSRule | null = null,
  ) {
    this.#parentStyleSheet = parentStyleSheet;
    this.parentRule = parentRule;
    bindDOMInterface(this, this);
  }

  get parentStyleSheet(): CSSStyleSheet | null {
    return this.#parentStyleSheet;
  }

  get cssText(): string {
    return this.ruleText;
  }

  set cssText(value: string) {
    this.ruleText = value;
    this.parentStyleSheet?.ruleChanged(this);
  }

  detachFromStyleSheet(): void {
    this.#parentStyleSheet = null;
  }
}

export class CSSImportRule extends CSSRule {
  override readonly type = CSSRule.IMPORT_RULE;
  readonly media: MediaList;
  #mediaText: string;
  #styleSheet: CSSStyleSheet | null = null;

  constructor(
    readonly href: string,
    mediaText: string,
    readonly layerName: string | null,
    readonly supportsText: string | null,
    parentStyleSheet: CSSStyleSheet,
  ) {
    super("", parentStyleSheet);
    this.#mediaText = serializeMediaQueryList(parseMediaQueryList(mediaText));
    this.media = new MediaList(
      () => this.#mediaText,
      (value) => {
        this.#mediaText = value;
        this.parentStyleSheet?.ruleChanged(this);
      },
    );
  }

  get styleSheet(): CSSStyleSheet | null {
    return this.#styleSheet;
  }

  setLoadedStyleSheet(sheet: CSSStyleSheet | null): void {
    this.#styleSheet = sheet;
  }

  override get cssText(): string {
    const modifiers = [
      this.layerName === null
        ? ""
        : this.layerName === ""
          ? "layer"
          : `layer(${this.layerName})`,
      this.supportsText === null ? "" : `supports(${this.supportsText})`,
      this.media.mediaText,
    ].filter((value) => value !== "");
    const escapedURL = this.href.replace(/(["\\])/gu, "\\$1");
    return `@import url("${escapedURL}")${modifiers.length === 0 ? "" : ` ${modifiers.join(" ")}`};`;
  }

  override set cssText(value: string) {
    if (value === this.cssText) {
      return;
    }
  }
}

export class CSSStyleRule extends CSSRule {
  readonly style: CSSStyleProperties;

  constructor(
    private selector: string,
    private declarations: string,
    parentStyleSheet: CSSStyleSheet | null = null,
    parentRule: CSSRule | null = null,
  ) {
    super(
      serializeStyleRule(selector, declarations),
      parentStyleSheet,
      parentRule,
    );
    this.style = createCSSStyleProperties(
      () => this.declarations,
      (value) => {
        this.declarations = value;
        this.updateRuleText();
      },
      this,
    );
  }

  get selectorText(): string {
    return this.selector;
  }

  set selectorText(value: string) {
    const selector = value.trim();
    if (selector === "") {
      return;
    }
    this.selector = selector;
    this.updateRuleText();
  }

  override set cssText(value: string) {
    const parsed = parseStyleRule(value);
    if (parsed === null) {
      return;
    }
    this.selector = parsed.selector;
    this.declarations = parsed.declarations;
    this.updateRuleText();
  }

  override get cssText(): string {
    return super.cssText;
  }

  private updateRuleText(): void {
    super.cssText = serializeStyleRule(this.selector, this.declarations);
  }
}

export class CSSGroupingRule extends CSSRule {
  readonly #rules: CSSRule[];
  readonly #cssRules = new CSSRuleList(() => this.#rules);

  constructor(
    private readonly ruleName: string,
    block: string,
    parentStyleSheet: CSSStyleSheet | null = null,
    parentRule: CSSRule | null = null,
  ) {
    super("", parentStyleSheet, parentRule);
    this.#rules = parseRuleList(block, parentStyleSheet, this);
  }

  get cssRules(): CSSRuleList {
    return this.#cssRules;
  }

  insertRule(rule: string, index = this.#rules.length): number {
    const insertionIndex = index >>> 0;
    if (insertionIndex > this.#rules.length) {
      throw new DOMException(
        "Rule index is outside the rule list",
        "IndexSizeError",
      );
    }
    const ruleText = rule.trim();
    if (/^@(import|namespace)\b/iu.test(ruleText)) {
      throw new DOMException(
        "The rule is not allowed inside a grouping rule",
        "HierarchyRequestError",
      );
    }
    const parsed = createRule(ruleText, this.parentStyleSheet, this);
    if (parsed === null) {
      throw new DOMException("The rule could not be parsed", "SyntaxError");
    }
    this.#rules.splice(insertionIndex, 0, parsed);
    this.ruleChanged();
    return insertionIndex;
  }

  deleteRule(index: number): void {
    const deletionIndex = index >>> 0;
    if (deletionIndex >= this.#rules.length) {
      throw new DOMException(
        "Rule index is outside the rule list",
        "IndexSizeError",
      );
    }
    this.#rules.splice(deletionIndex, 1);
    this.ruleChanged();
  }

  override get cssText(): string {
    return `${this.ruleName} { ${serializeRules(this.#rules)} }`;
  }

  override set cssText(value: string) {
    if (value === this.cssText) {
      return;
    }
  }

  override detachFromStyleSheet(): void {
    super.detachFromStyleSheet();
    for (const rule of this.#rules) {
      rule.detachFromStyleSheet();
    }
  }

  protected serializedRules(): string {
    return serializeRules(this.#rules);
  }

  protected ruleChanged(): void {
    this.parentStyleSheet?.ruleChanged(this);
  }
}

export class CSSConditionRule extends CSSGroupingRule {
  constructor(
    ruleName: string,
    private condition: string,
    block: string,
    parentStyleSheet: CSSStyleSheet | null = null,
    parentRule: CSSRule | null = null,
  ) {
    super(`${ruleName} ${condition}`, block, parentStyleSheet, parentRule);
  }

  get conditionText(): string {
    return this.condition;
  }

  protected setConditionText(value: string): void {
    this.condition = value;
    this.ruleChanged();
  }
}

export class CSSMediaRule extends CSSConditionRule {
  readonly #media: MediaList;

  constructor(
    condition: string,
    block: string,
    parentStyleSheet: CSSStyleSheet | null = null,
    parentRule: CSSRule | null = null,
  ) {
    const normalizedCondition = serializeMediaQueryList(
      parseMediaQueryList(condition),
    );
    super("@media", normalizedCondition, block, parentStyleSheet, parentRule);
    this.#media = new MediaList(
      () => this.conditionText,
      (value) => {
        this.setConditionText(value);
      },
    );
  }

  override readonly type = CSSRule.MEDIA_RULE;

  get media(): MediaList {
    return this.#media;
  }

  override get cssText(): string {
    return `@media ${this.conditionText} { ${this.serializedRules()} }`;
  }

  override set cssText(value: string) {
    if (value === this.cssText) {
      return;
    }
  }
}

export class CSSRuleList implements Iterable<CSSRule> {
  readonly [index: number]: CSSRule;

  constructor(private readonly rules: () => readonly CSSRule[]) {
    bindDOMInterface(this, this);
  }

  get length(): number {
    return this.rules().length;
  }

  item(index: number): CSSRule | null {
    return this.rules()[index] ?? null;
  }

  [Symbol.iterator](): Iterator<CSSRule> {
    return this.rules()[Symbol.iterator]();
  }
}

export class MediaList implements Iterable<string> {
  readonly [index: number]: string;

  constructor(
    private readonly read: () => string,
    private readonly write: (value: string) => void,
  ) {
    bindDOMInterface(this, this);
  }

  get mediaText(): string {
    return serializeMediaQueryList(parseMediaQueryList(this.read()));
  }

  set mediaText(value: string) {
    this.write(serializeMediaQueryList(parseMediaQueryList(value)));
  }

  get length(): number {
    return parseMediaQueryList(this.read()).length;
  }

  item(index: number): string | null {
    if (!Number.isInteger(index) || index < 0) {
      return null;
    }
    return parseMediaQueryList(this.read())[index] ?? null;
  }

  appendMedium(medium: string): void {
    const parsed = parseMediaQueryList(medium);
    if (parsed.length !== 1) {
      return;
    }
    const query = parsed[0];
    if (query === undefined) {
      return;
    }
    const media = parseMediaQueryList(this.read());
    if (!media.includes(query)) {
      media.push(query);
      this.write(serializeMediaQueryList(media));
    }
  }

  deleteMedium(medium: string): void {
    const parsed = parseMediaQueryList(medium);
    const media = parseMediaQueryList(this.read());
    const retained =
      parsed.length === 1 ? media.filter((item) => item !== parsed[0]) : media;
    if (retained.length === media.length) {
      throw new DOMException("The medium was not found", "NotFoundError");
    }
    this.write(serializeMediaQueryList(retained));
  }

  toString(): string {
    return this.mediaText;
  }

  [Symbol.iterator](): Iterator<string> {
    return parseMediaQueryList(this.read())[Symbol.iterator]();
  }
}

export class CSSStyleSheet {
  readonly #rules: CSSRule[] = [];
  readonly #cssRules = new CSSRuleList(() => this.#rules);
  readonly #media: MediaList;
  #constructedMedia = "";
  #ownerNode: Element | null;
  #disabled = false;
  #changeSteps: (() => void) | null = null;

  readonly constructed: boolean;
  readonly constructorDocument: Document | null;
  readonly baseURL: string | null;

  constructor(
    ownerNode: Element | null = null,
    constructorDocument: Document | null = null,
    baseURL: string | null = null,
    importedText?: string,
  ) {
    bindDOMInterface(this, this);
    this.#ownerNode = ownerNode;
    this.constructed = ownerNode === null;
    this.constructorDocument = this.constructed ? constructorDocument : null;
    this.baseURL = this.constructed
      ? (baseURL ?? constructorDocument?.baseURI ?? null)
      : (baseURL ?? ownerNode?.baseURI ?? null);
    this.#media = new MediaList(
      () => this.ownerNode?.getAttribute("media") ?? this.#constructedMedia,
      (value) => {
        if (this.ownerNode === null) {
          this.#constructedMedia = value;
        } else {
          this.ownerNode.setAttribute("media", value);
        }
      },
    );
    if (importedText === undefined) {
      this.replaceFromOwnerNode();
    } else {
      this.#rules.push(...parseRuleList(importedText, this));
    }
  }

  get ownerNode(): Element | null {
    return this.#ownerNode;
  }

  get disabled(): boolean {
    return this.#disabled;
  }

  set disabled(value: boolean) {
    if (this.#disabled === value) {
      return;
    }
    this.#disabled = value;
    this.#changeSteps?.();
  }

  detachFromOwnerNode(): void {
    this.#ownerNode = null;
  }

  get media(): MediaList {
    return this.#media;
  }

  get cssRules(): CSSRuleList {
    this.replaceFromOwnerNodeIfChanged();
    return this.#cssRules;
  }

  get rules(): CSSRuleList {
    return this.cssRules;
  }

  insertRule(rule: string, index = this.cssRules.length): number {
    const ruleText = rule.trim();
    const insertionIndex = index >>> 0;
    if (insertionIndex > this.#rules.length) {
      throw new DOMException(
        "Rule index is outside the rule list",
        "IndexSizeError",
      );
    }
    const parsed = createRule(ruleText, this);
    if (parsed === null) {
      throw new DOMException("The rule could not be parsed", "SyntaxError");
    }
    this.#rules.splice(insertionIndex, 0, parsed);
    this.updateOwnerNode();
    this.#changeSteps?.();
    return insertionIndex;
  }

  deleteRule(index: number): void {
    const deletionIndex = index >>> 0;
    if (deletionIndex >= this.#rules.length) {
      throw new DOMException(
        "Rule index is outside the rule list",
        "IndexSizeError",
      );
    }
    this.#rules.splice(deletionIndex, 1)[0]?.detachFromStyleSheet();
    this.updateOwnerNode();
    this.#changeSteps?.();
  }

  replaceSync(text: string): void {
    if (!this.constructed) {
      throw new DOMException(
        "The stylesheet was not constructed by a CSSStyleSheet constructor",
        "NotAllowedError",
      );
    }
    const replacement = parseRuleList(text, this, null, true);
    for (const rule of this.#rules) {
      rule.detachFromStyleSheet();
    }
    this.#rules.splice(0, this.#rules.length, ...replacement);
    this.#changeSteps?.();
  }

  replace(text: string): Promise<CSSStyleSheet> {
    return Promise.resolve().then(() => {
      this.replaceSync(text);
      return this;
    });
  }

  ruleChanged(_rule: CSSRule): void {
    this.updateOwnerNode();
    this.#changeSteps?.();
  }

  setChangeSteps(steps: (() => void) | null): void {
    this.#changeSteps = steps;
  }

  private replaceFromOwnerNodeIfChanged(): void {
    if (
      this.ownerNode?.localName === "style" &&
      serializeRules(this.#rules) !== (this.ownerNode.textContent ?? "")
    ) {
      this.replaceFromOwnerNode();
    }
  }

  private replaceFromOwnerNode(): void {
    if (this.ownerNode?.localName !== "style") {
      return;
    }
    const replacement = parseRuleList(this.ownerNode.textContent ?? "", this);
    for (const rule of this.#rules) {
      rule.detachFromStyleSheet();
    }
    this.#rules.splice(0, this.#rules.length, ...replacement);
  }

  private updateOwnerNode(): void {
    if (this.ownerNode?.localName === "style") {
      this.ownerNode.textContent = serializeRules(this.#rules);
    }
  }
}

export class StyleSheetList implements Iterable<CSSStyleSheet> {
  readonly [index: number]: CSSStyleSheet;

  constructor(private readonly root: Document | ShadowRoot) {
    bindDOMInterface(this, this);
  }

  get length(): number {
    return this.sheets().length;
  }

  item(index: number): CSSStyleSheet | null {
    return this.sheets()[index] ?? null;
  }

  [Symbol.iterator](): Iterator<CSSStyleSheet> {
    return this.sheets()[Symbol.iterator]();
  }

  private sheets(): CSSStyleSheet[] {
    const elements = this.root.querySelectorAll("style, link");
    const sheets: CSSStyleSheet[] = [];
    for (let index = 0; index < elements.length; index += 1) {
      const element = elements.item(index);
      if (element === null) {
        continue;
      }
      const sheet =
        element.localName === "style"
          ? styleSheetForElement(element)
          : linkedStyleSheetForElement(element);
      if (sheet !== null) {
        sheets.push(sheet);
      }
    }
    return sheets;
  }
}

export function styleSheetForElement(element: Element): CSSStyleSheet | null {
  if (!element.isConnected) {
    return null;
  }
  let sheet = STYLE_SHEETS.get(element);
  if (sheet === undefined) {
    sheet = new CSSStyleSheet(element);
    STYLE_SHEETS.set(element, sheet);
  }
  return sheet;
}

function linkedStyleSheetForElement(element: Element): CSSStyleSheet | null {
  return STYLE_SHEETS.get(element) ?? null;
}

export function associateLinkedStyleSheet(
  element: Element,
  text: string,
  baseURL: string,
  disabled: boolean,
  changeSteps: (() => void) | null = null,
): CSSStyleSheet {
  removeStyleSheetForElement(element);
  const sheet = new CSSStyleSheet(element, null, baseURL, text);
  sheet.setChangeSteps(changeSteps);
  sheet.disabled = disabled;
  STYLE_SHEETS.set(element, sheet);
  return sheet;
}

export function removeStyleSheetForElement(element: Element): void {
  const sheet = STYLE_SHEETS.get(element);
  if (sheet === undefined) {
    return;
  }
  sheet.detachFromOwnerNode();
  sheet.setChangeSteps(null);
  STYLE_SHEETS.delete(element);
}

export function importRulesForStyleSheet(
  sheet: CSSStyleSheet,
): readonly CSSImportRule[] {
  return Array.from(sheet.cssRules).filter(
    (rule): rule is CSSImportRule => rule instanceof CSSImportRule,
  );
}

export function createImportedCSSStyleSheet(
  text: string,
  baseURL: string,
): CSSStyleSheet {
  return new CSSStyleSheet(null, null, baseURL, text);
}

export function styleSheetsForRoot(
  root: Document | ShadowRoot,
): StyleSheetList {
  let list = STYLE_SHEET_LISTS.get(root);
  if (list === undefined) {
    list = new StyleSheetList(root);
    STYLE_SHEET_LISTS.set(root, list);
  }
  return list;
}

setHTMLStyleSheetProvider(styleSheetForElement);
setHTMLLinkStyleSheetProvider(linkedStyleSheetForElement);
setStyleSheetsProvider(styleSheetsForRoot);

function parseMediaQueryList(source: string): string[] {
  if (source.trim() === "") {
    return [];
  }
  return splitMediaQueries(source).map(serializeMediaQuery);
}

function splitMediaQueries(source: string): string[] {
  const queries: string[] = [];
  let start = 0;
  let depth = 0;
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === "(") {
      depth += 1;
    } else if (source[index] === ")") {
      depth -= 1;
    } else if (source[index] === "," && depth === 0) {
      queries.push(source.slice(start, index));
      start = index + 1;
    }
  }
  queries.push(source.slice(start));
  return queries;
}

function serializeMediaQuery(source: string): string {
  const query = source.trim().toLowerCase();
  if (
    query === "" ||
    !hasBalancedParentheses(query) ||
    /[^a-z0-9\s():./%_-]/u.test(query)
  ) {
    return "not all";
  }
  return query
    .replace(/\s+/gu, " ")
    .replace(/\s*:\s*/gu, ": ")
    .replace(/\(\s+/gu, "(")
    .replace(/\s+\)/gu, ")");
}

function hasBalancedParentheses(source: string): boolean {
  let depth = 0;
  for (const character of source) {
    if (character === "(") {
      depth += 1;
    } else if (character === ")") {
      depth -= 1;
      if (depth < 0) {
        return false;
      }
    }
  }
  return depth === 0;
}

function serializeMediaQueryList(queries: readonly string[]): string {
  return queries.join(", ");
}

function parseRuleList(
  source: string,
  sheet: CSSStyleSheet | null,
  parentRule: CSSRule | null = null,
  ignoreImportRules = false,
): CSSRule[] {
  const rules: CSSRule[] = [];
  let start = 0;
  let depth = 0;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (character === "{") {
      depth += 1;
    } else if (character === ";" && depth === 0) {
      const statement = source.slice(start, index + 1).trim();
      if (!ignoreImportRules || !/^@import\b/iu.test(statement)) {
        const rule = createRule(statement, sheet, parentRule);
        if (rule !== null) {
          rules.push(rule);
        }
      }
      start = index + 1;
    } else if (character === "}") {
      depth -= 1;
      if (depth === 0) {
        const rule = createRule(
          source.slice(start, index + 1).trim(),
          sheet,
          parentRule,
        );
        if (rule !== null) {
          rules.push(rule);
        }
        start = index + 1;
      }
    }
  }
  return rules;
}

function createRule(
  source: string,
  sheet: CSSStyleSheet | null,
  parentRule: CSSRule | null = null,
): CSSRule | null {
  if (sheet !== null && /^@import\b/iu.test(source)) {
    return parseImportRule(source, sheet);
  }
  if (/^@media\b/iu.test(source) && hasBalancedBlock(source)) {
    const openingBrace = source.indexOf("{");
    return new CSSMediaRule(
      source.slice("@media".length, openingBrace).trim(),
      source.slice(openingBrace + 1, -1).trim(),
      sheet,
      parentRule,
    );
  }
  if (source.startsWith("@") && hasBalancedBlock(source)) {
    return new CSSRule(source, sheet, parentRule);
  }
  const parsed = parseStyleRule(source);
  return parsed === null
    ? null
    : new CSSStyleRule(parsed.selector, parsed.declarations, sheet, parentRule);
}

function parseImportRule(
  source: string,
  sheet: CSSStyleSheet,
): CSSImportRule | null {
  const prelude = source
    .replace(/^@import\s*/iu, "")
    .replace(/;\s*$/u, "")
    .trim();
  const url = consumeImportURL(prelude);
  if (url === null) {
    return null;
  }
  let modifiers = prelude.slice(url.end).trim();
  let layerName: string | null = null;
  let invalidLayer = false;
  if (/^layer(?:\s|$)/iu.test(modifiers)) {
    layerName = "";
    modifiers = modifiers.slice("layer".length).trim();
  } else if (/^layer\(/iu.test(modifiers)) {
    const layer = consumeFunction(modifiers, "layer");
    const name = layer?.value.trim() ?? "";
    if (
      layer !== null &&
      /^[-_a-z][-_a-z0-9]*(?:\.[-_a-z][-_a-z0-9]*)*$/iu.test(name)
    ) {
      layerName = name;
      modifiers = modifiers.slice(layer.end).trim();
    } else if (layer !== null) {
      invalidLayer = true;
      modifiers = modifiers.slice(layer.end).trim();
    }
  }
  let supportsText: string | null = null;
  if (invalidLayer) {
    const comma = modifiers.indexOf(",");
    modifiers = `not all${comma < 0 ? "" : modifiers.slice(comma)}`;
  } else if (/^supports\(/iu.test(modifiers)) {
    const supports = consumeFunction(modifiers, "supports");
    if (supports !== null && supports.value.trim() !== "") {
      supportsText = supports.value.trim();
      modifiers = modifiers.slice(supports.end).trim();
    }
  }
  return new CSSImportRule(
    url.value,
    modifiers,
    layerName,
    supportsText,
    sheet,
  );
}

function consumeImportURL(
  source: string,
): { value: string; end: number } | null {
  const quote = source[0];
  if (quote === '"' || quote === "'") {
    let value = "";
    for (let index = 1; index < source.length; index += 1) {
      if (source[index] === quote) {
        return { value, end: index + 1 };
      }
      if (source[index] === "\\" && index + 1 < source.length) {
        index += 1;
      }
      value += source[index] ?? "";
    }
    return null;
  }
  if (!/^url\(/iu.test(source)) {
    return null;
  }
  const url = consumeFunction(source, "url");
  if (url === null) {
    return null;
  }
  const value = url.value.trim();
  const first = value[0];
  const unquoted =
    (first === '"' || first === "'") && value.at(-1) === first
      ? value.slice(1, -1)
      : value;
  return unquoted === "" ? null : { value: unquoted, end: url.end };
}

function consumeFunction(
  source: string,
  name: string,
): { value: string; end: number } | null {
  const opening = name.length;
  if (
    source.slice(0, name.length).toLowerCase() !== name ||
    source[opening] !== "("
  ) {
    return null;
  }
  let depth = 1;
  let quote: string | null = null;
  for (let index = opening + 1; index < source.length; index += 1) {
    const character = source[index];
    if (quote !== null) {
      if (character === "\\") {
        index += 1;
      } else if (character === quote) {
        quote = null;
      }
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === "(") {
      depth += 1;
    } else if (character === ")") {
      depth -= 1;
      if (depth === 0) {
        return {
          value: source.slice(opening + 1, index),
          end: index + 1,
        };
      }
    }
  }
  return null;
}

function parseStyleRule(
  source: string,
): { selector: string; declarations: string } | null {
  if (!hasBalancedBlock(source)) {
    return null;
  }
  const openingBrace = source.indexOf("{");
  const selector = source.slice(0, openingBrace).trim();
  if (selector === "" || selector.startsWith("@")) {
    return null;
  }
  return {
    selector,
    declarations: source.slice(openingBrace + 1, -1).trim(),
  };
}

function hasBalancedBlock(source: string): boolean {
  const openingBrace = source.indexOf("{");
  if (openingBrace < 1 || !source.endsWith("}")) {
    return false;
  }
  let depth = 0;
  for (let index = openingBrace; index < source.length; index += 1) {
    if (source[index] === "{") {
      depth += 1;
    } else if (source[index] === "}") {
      depth -= 1;
      if (depth === 0 && index !== source.length - 1) {
        return false;
      }
      if (depth < 0) {
        return false;
      }
    }
  }
  return depth === 0;
}

function serializeStyleRule(selector: string, declarations: string): string {
  return `${selector} { ${declarations} }`;
}

function serializeRules(rules: readonly CSSRule[]): string {
  return rules.map((rule) => rule.cssText).join("\n");
}
