import { tokenizeCSS } from "../css/syntax.js";
import { bindDOMInterface } from "../dom/binding.js";
import type { Document, Element } from "../dom/nodes.js";
import {
  setAdoptedStyleSheetsProvider,
  setStyleSheetsProvider,
  ShadowRoot,
} from "../dom/nodes.js";
import { DOMException } from "../dom-exception.js";
import type { CSSStyleProperties } from "../html-elements.js";
import {
  createCSSStyleProperties,
  setHTMLLinkStyleSheetProvider,
  setHTMLStyleSheetProvider,
} from "../html-elements.js";

const STYLE_SHEETS = new WeakMap<Element, CSSStyleSheet>();
const STYLE_SHEET_LISTS = new WeakMap<Document | ShadowRoot, StyleSheetList>();
const ADOPTED_STYLE_SHEETS = new WeakMap<
  Document | ShadowRoot,
  CSSStyleSheet[]
>();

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
  static readonly FONT_FACE_RULE = 5;
  static readonly PAGE_RULE = 6;
  static readonly KEYFRAMES_RULE = 7;
  static readonly KEYFRAME_RULE = 8;
  static readonly NAMESPACE_RULE = 10;
  static readonly COUNTER_STYLE_RULE = 11;
  static readonly SUPPORTS_RULE = 12;
  static readonly FONT_FEATURE_VALUES_RULE = 14;

  readonly STYLE_RULE = 1;
  readonly IMPORT_RULE = 3;
  readonly MEDIA_RULE = 4;
  readonly FONT_FACE_RULE = 5;
  readonly PAGE_RULE = 6;
  readonly KEYFRAMES_RULE = 7;
  readonly KEYFRAME_RULE = 8;
  readonly NAMESPACE_RULE = 10;
  readonly COUNTER_STYLE_RULE = 11;
  readonly SUPPORTS_RULE = 12;
  readonly FONT_FEATURE_VALUES_RULE = 14;
  readonly type: number = CSSRule.STYLE_RULE;
  #parentStyleSheet: CSSStyleSheet | null;
  #parentRule: CSSRule | null;

  constructor(
    private ruleText: string,
    parentStyleSheet: CSSStyleSheet | null = null,
    parentRule: CSSRule | null = null,
  ) {
    this.#parentStyleSheet = parentStyleSheet;
    this.#parentRule = parentRule;
    bindDOMInterface(this, this);
  }

  get parentStyleSheet(): CSSStyleSheet | null {
    return this.#parentStyleSheet;
  }

  get parentRule(): CSSRule | null {
    return this.#parentRule;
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
    this.#parentRule = null;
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
    if (!isValidStyleRuleSelector(selector)) {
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

abstract class CSSDeclarationRule extends CSSRule {
  readonly style: CSSStyleProperties;

  constructor(
    private readonly ruleName: string,
    private prelude: string,
    private declarations: string,
    parentStyleSheet: CSSStyleSheet | null = null,
    parentRule: CSSRule | null = null,
  ) {
    super("", parentStyleSheet, parentRule);
    this.style = createCSSStyleProperties(
      () => this.declarations,
      (value) => {
        this.declarations = value;
        this.notifyChanged();
      },
      this,
    );
  }

  protected get rulePrelude(): string {
    return this.prelude;
  }

  protected set rulePrelude(value: string) {
    this.prelude = value;
    this.notifyChanged();
  }

  override get cssText(): string {
    const prelude = this.prelude === "" ? "" : ` ${this.prelude}`;
    const declarations = this.style.cssText;
    return declarations === ""
      ? `${this.ruleName}${prelude} { }`
      : `${this.ruleName}${prelude} { ${declarations} }`;
  }

  override set cssText(value: string) {
    if (value === this.cssText) {
      return;
    }
  }

  private notifyChanged(): void {
    this.parentStyleSheet?.ruleChanged(this);
  }
}

export class CSSFontFaceRule extends CSSDeclarationRule {
  override readonly type = CSSRule.FONT_FACE_RULE;

  constructor(
    declarations: string,
    parentStyleSheet: CSSStyleSheet | null = null,
    parentRule: CSSRule | null = null,
  ) {
    super("@font-face", "", declarations, parentStyleSheet, parentRule);
  }
}

export class CSSPageRule extends CSSDeclarationRule {
  override readonly type = CSSRule.PAGE_RULE;

  constructor(
    selectorText: string,
    declarations: string,
    parentStyleSheet: CSSStyleSheet | null = null,
    parentRule: CSSRule | null = null,
  ) {
    super("@page", selectorText, declarations, parentStyleSheet, parentRule);
  }

  get selectorText(): string {
    return this.rulePrelude;
  }

  set selectorText(value: string) {
    const selector = value.trim();
    if (selector !== "" && !isValidPageSelector(selector)) {
      return;
    }
    this.rulePrelude = selector;
  }
}

export class CSSKeyframeRule extends CSSDeclarationRule {
  override readonly type = CSSRule.KEYFRAME_RULE;

  constructor(
    keyText: string,
    declarations: string,
    parentStyleSheet: CSSStyleSheet | null = null,
    parentRule: CSSRule | null = null,
  ) {
    super(
      "",
      serializeKeyframeSelector(keyText) ?? keyText,
      declarations,
      parentStyleSheet,
      parentRule,
    );
  }

  get keyText(): string {
    return this.rulePrelude;
  }

  set keyText(value: string) {
    const keyText = serializeKeyframeSelector(value);
    if (keyText === null) {
      throw new DOMException("The keyframe selector is invalid", "SyntaxError");
    }
    this.rulePrelude = keyText;
  }

  override get cssText(): string {
    return `${this.keyText} { ${this.style.cssText} }`;
  }
}

export class CSSKeyframesRule extends CSSRule {
  override readonly type = CSSRule.KEYFRAMES_RULE;
  readonly #rules: CSSKeyframeRule[];
  readonly #cssRules = new CSSRuleList(() => this.#rules);
  #name: string;

  constructor(
    name: string,
    block: string,
    parentStyleSheet: CSSStyleSheet | null = null,
    parentRule: CSSRule | null = null,
  ) {
    super("", parentStyleSheet, parentRule);
    this.#name = serializeKeyframesName(name) ?? name;
    this.#rules = parseKeyframeRuleList(block, parentStyleSheet, this);
  }

  get name(): string {
    return this.#name;
  }

  set name(value: string) {
    const name = serializeKeyframesName(value);
    if (name !== null) {
      this.#name = name;
      this.parentStyleSheet?.ruleChanged(this);
    }
  }

  get cssRules(): CSSRuleList {
    return this.#cssRules;
  }

  get length(): number {
    return this.#rules.length;
  }

  appendRule(rule: string): void {
    const parsed = parseKeyframeRule(rule, this.parentStyleSheet, this);
    if (parsed !== null) {
      this.#rules.push(parsed);
      this.parentStyleSheet?.ruleChanged(this);
    }
  }

  deleteRule(select: string): void {
    const keyText = serializeKeyframeSelector(select);
    if (keyText === null) {
      return;
    }
    const index = this.#rules.findIndex((rule) => rule.keyText === keyText);
    if (index >= 0) {
      this.#rules.splice(index, 1)[0]?.detachFromStyleSheet();
      this.parentStyleSheet?.ruleChanged(this);
    }
  }

  findRule(select: string): CSSKeyframeRule | null {
    const keyText = serializeKeyframeSelector(select);
    if (keyText === null) {
      return null;
    }
    return this.#rules.findLast((rule) => rule.keyText === keyText) ?? null;
  }

  override get cssText(): string {
    const name = /^(none|initial|inherit|unset|revert|revert-layer)$/iu.test(
      this.name,
    )
      ? JSON.stringify(this.name)
      : this.name;
    return `@keyframes ${name} { ${serializeRules(this.#rules)} }`;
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
}

export class CSSNamespaceRule extends CSSRule {
  override readonly type = CSSRule.NAMESPACE_RULE;

  constructor(
    readonly namespaceURI: string,
    readonly prefix: string,
    parentStyleSheet: CSSStyleSheet | null = null,
  ) {
    super("", parentStyleSheet);
  }

  override get cssText(): string {
    const prefix = this.prefix === "" ? "" : `${this.prefix} `;
    const uri = this.namespaceURI.replace(/(["\\])/gu, "\\$1");
    return `@namespace ${prefix}url("${uri}");`;
  }

  override set cssText(value: string) {
    if (value === this.cssText) {
      return;
    }
  }
}

export class CSSCounterStyleRule extends CSSRule {
  override readonly type = CSSRule.COUNTER_STYLE_RULE;

  constructor(
    readonly name: string,
    private readonly declarations: string,
    parentStyleSheet: CSSStyleSheet | null = null,
    parentRule: CSSRule | null = null,
  ) {
    super("", parentStyleSheet, parentRule);
  }

  override get cssText(): string {
    const declarations = this.declarations.replace(/\s+/gu, " ").trim();
    return declarations === ""
      ? `@counter-style ${this.name} { }`
      : `@counter-style ${this.name} { ${declarations} }`;
  }
}

export class CSSFontFeatureValuesRule extends CSSRule {
  override readonly type = CSSRule.FONT_FEATURE_VALUES_RULE;

  constructor(
    readonly fontFamily: string,
    private readonly block: string,
    parentStyleSheet: CSSStyleSheet | null = null,
    parentRule: CSSRule | null = null,
  ) {
    super("", parentStyleSheet, parentRule);
  }

  override get cssText(): string {
    const block = this.block.replace(/\s+/gu, " ").trim();
    return block === ""
      ? `@font-feature-values ${this.fontFamily} { }`
      : `@font-feature-values ${this.fontFamily} { ${block} }`;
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

  insertRule(rule: string, index = 0): number {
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
    this.#rules.splice(deletionIndex, 1)[0]?.detachFromStyleSheet();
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

export class CSSSupportsRule extends CSSConditionRule {
  override readonly type = CSSRule.SUPPORTS_RULE;

  constructor(
    condition: string,
    block: string,
    parentStyleSheet: CSSStyleSheet | null = null,
    parentRule: CSSRule | null = null,
  ) {
    super("@supports", condition.trim(), block, parentStyleSheet, parentRule);
  }
}

export class CSSContainerRule extends CSSConditionRule {
  override readonly type = 0;

  constructor(
    condition: string,
    block: string,
    parentStyleSheet: CSSStyleSheet | null = null,
    parentRule: CSSRule | null = null,
  ) {
    super("@container", condition.trim(), block, parentStyleSheet, parentRule);
  }
}

export class CSSScopeRule extends CSSGroupingRule {
  override readonly type = 0;

  constructor(
    prelude: string,
    block: string,
    parentStyleSheet: CSSStyleSheet | null = null,
    parentRule: CSSRule | null = null,
  ) {
    super(
      prelude.trim() === "" ? "@scope" : `@scope ${prelude.trim()}`,
      block,
      parentStyleSheet,
      parentRule,
    );
  }
}

export class CSSLayerBlockRule extends CSSGroupingRule {
  override readonly type = 0;

  constructor(
    readonly name: string,
    block: string,
    parentStyleSheet: CSSStyleSheet | null = null,
    parentRule: CSSRule | null = null,
  ) {
    super(
      name === "" ? "@layer" : `@layer ${name}`,
      block,
      parentStyleSheet,
      parentRule,
    );
  }
}

export class CSSLayerStatementRule extends CSSRule {
  override readonly type = 0;

  constructor(
    readonly nameList: readonly string[],
    parentStyleSheet: CSSStyleSheet | null = null,
    parentRule: CSSRule | null = null,
  ) {
    super("", parentStyleSheet, parentRule);
  }

  override get cssText(): string {
    return `@layer ${this.nameList.join(", ")};`;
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
  #ownerText: string | null = null;
  #disabled = false;
  #changeSteps: (() => void) | null = null;

  readonly constructed: boolean;
  readonly constructorDocument: Document | null;
  readonly baseURL: string | null;
  readonly href: string | null;
  readonly type = "text/css";
  readonly ownerRule: CSSImportRule | null;
  readonly originClean: boolean;

  constructor(
    ownerNode: Element | null = null,
    constructorDocument: Document | null = null,
    baseURL: string | null = null,
    importedText?: string,
    ownerRule: CSSImportRule | null = null,
    originClean = true,
    media: MediaList | null = null,
  ) {
    bindDOMInterface(this, this);
    this.#ownerNode = ownerNode;
    this.ownerRule = ownerRule;
    this.originClean = originClean;
    this.constructed = ownerNode === null && importedText === undefined;
    this.constructorDocument = this.constructed ? constructorDocument : null;
    this.baseURL = this.constructed
      ? (baseURL ?? constructorDocument?.baseURI ?? null)
      : (baseURL ?? ownerNode?.baseURI ?? null);
    this.href =
      ownerNode?.localName === "link" || ownerRule !== null
        ? this.baseURL
        : null;
    this.#media =
      media ??
      new MediaList(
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

  get title(): string | null {
    const title = this.ownerNode?.getAttribute("title") ?? null;
    return title === null || title === "" ? null : title;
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

  removeRule(index = 0): void {
    this.deleteRule(index);
  }

  detachFromOwnerNode(): void {
    this.#ownerNode = null;
    this.#ownerText = null;
  }

  get media(): MediaList {
    return this.#media;
  }

  get cssRules(): CSSRuleList {
    if (!this.originClean) {
      throw new DOMException(
        "The stylesheet rules are not accessible across origins",
        "SecurityError",
      );
    }
    return this.rulesForStyleComputation();
  }

  rulesForStyleComputation(): CSSRuleList {
    this.replaceFromOwnerNodeIfChanged();
    return this.#cssRules;
  }

  get rules(): CSSRuleList {
    return this.cssRules;
  }

  insertRule(rule: string, index = 0): number {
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
    validateTopLevelRuleInsertion(this.#rules, parsed, insertionIndex);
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
    if (
      this.#rules[deletionIndex] instanceof CSSNamespaceRule &&
      this.#rules
        .slice(deletionIndex + 1)
        .some(
          (rule) =>
            !(rule instanceof CSSImportRule) &&
            !(rule instanceof CSSNamespaceRule),
        )
    ) {
      throw new DOMException(
        "A namespace rule used by later rules cannot be removed",
        "InvalidStateError",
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
    const ownerText = this.ownerStyleText();
    if (ownerText !== null && ownerText !== this.#ownerText) {
      this.replaceFromOwnerNode();
    }
  }

  private replaceFromOwnerNode(): void {
    const ownerText = this.ownerStyleText();
    if (ownerText === null) {
      return;
    }
    const replacement = parseRuleList(ownerText, this);
    for (const rule of this.#rules) {
      rule.detachFromStyleSheet();
    }
    this.#rules.splice(0, this.#rules.length, ...replacement);
    this.#ownerText = ownerText;
  }

  private updateOwnerNode(): void {
    if (this.ownerNode?.localName === "style") {
      const ownerText = serializeRules(this.#rules);
      this.#ownerText = ownerText;
      this.ownerNode.textContent = ownerText;
    }
  }

  private ownerStyleText(): string | null {
    return this.ownerNode?.localName === "style"
      ? (this.ownerNode.textContent ?? "")
      : null;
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
  originClean = true,
): CSSStyleSheet {
  removeStyleSheetForElement(element);
  const sheet = new CSSStyleSheet(
    element,
    null,
    baseURL,
    text,
    null,
    originClean,
  );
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
  return Array.from(sheet.rulesForStyleComputation()).filter(
    (rule): rule is CSSImportRule => rule instanceof CSSImportRule,
  );
}

export function createImportedCSSStyleSheet(
  text: string,
  baseURL: string,
  ownerRule: CSSImportRule | null = null,
  originClean = true,
): CSSStyleSheet {
  return new CSSStyleSheet(
    null,
    null,
    baseURL,
    text,
    ownerRule,
    originClean,
    ownerRule?.media ?? null,
  );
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

export function adoptedStyleSheetsForRoot(
  root: Document | ShadowRoot,
): CSSStyleSheet[] {
  let sheets = ADOPTED_STYLE_SHEETS.get(root);
  if (sheets === undefined) {
    sheets = [];
    ADOPTED_STYLE_SHEETS.set(root, sheets);
  }
  return sheets;
}

export function setAdoptedStyleSheetsForRoot(
  root: Document | ShadowRoot,
  sheets: readonly CSSStyleSheet[],
): void {
  const document = root instanceof ShadowRoot ? root.ownerDocument : root;
  for (const sheet of sheets) {
    if (!sheet.constructed || sheet.constructorDocument !== document) {
      throw new DOMException(
        "An adopted stylesheet must be constructed for this document",
        "NotAllowedError",
      );
    }
  }
  const target = adoptedStyleSheetsForRoot(root);
  target.splice(0, target.length, ...sheets);
}

setHTMLStyleSheetProvider(styleSheetForElement);
setHTMLLinkStyleSheetProvider(linkedStyleSheetForElement);
setStyleSheetsProvider(styleSheetsForRoot);
setAdoptedStyleSheetsProvider(
  adoptedStyleSheetsForRoot,
  setAdoptedStyleSheetsForRoot,
);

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
  if (sheet !== null && parentRule === null && /^@import\b/iu.test(source)) {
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
  for (const [prefix, create] of [
    [
      "@supports",
      (prelude: string, block: string) =>
        new CSSSupportsRule(prelude, block, sheet, parentRule),
    ],
    [
      "@container",
      (prelude: string, block: string) =>
        new CSSContainerRule(prelude, block, sheet, parentRule),
    ],
    [
      "@scope",
      (prelude: string, block: string) =>
        new CSSScopeRule(prelude, block, sheet, parentRule),
    ],
    [
      "@layer",
      (prelude: string, block: string) =>
        new CSSLayerBlockRule(prelude, block, sheet, parentRule),
    ],
  ] as const) {
    if (source.toLowerCase().startsWith(prefix) && hasBalancedBlock(source)) {
      const openingBrace = source.indexOf("{");
      return create(
        source.slice(prefix.length, openingBrace).trim(),
        source.slice(openingBrace + 1, -1).trim(),
      );
    }
  }
  if (/^@layer\b/iu.test(source) && /;\s*$/u.test(source)) {
    const names = source
      .replace(/^@layer\s*/iu, "")
      .replace(/;\s*$/u, "")
      .split(",")
      .map((name) => name.trim());
    return names.length > 0 && names.every(isCSSIdentifier)
      ? new CSSLayerStatementRule(names, sheet, parentRule)
      : null;
  }
  if (/^@(?:-webkit-)?keyframes\b/iu.test(source) && hasBalancedBlock(source)) {
    const openingBrace = source.indexOf("{");
    const name = source
      .slice(0, openingBrace)
      .replace(/^@(?:-webkit-)?keyframes\s*/iu, "")
      .trim();
    const serializedName = serializeKeyframesName(name);
    return serializedName === null
      ? null
      : new CSSKeyframesRule(
          serializedName,
          source.slice(openingBrace + 1, -1).trim(),
          sheet,
          parentRule,
        );
  }
  if (/^@font-face\b/iu.test(source) && hasBalancedBlock(source)) {
    const openingBrace = source.indexOf("{");
    if (source.slice("@font-face".length, openingBrace).trim() !== "") {
      return null;
    }
    return new CSSFontFaceRule(
      source.slice(openingBrace + 1, -1).trim(),
      sheet,
      parentRule,
    );
  }
  if (/^@page(?:\s|\{|$)/iu.test(source) && hasBalancedBlock(source)) {
    const openingBrace = source.indexOf("{");
    const selector = source.slice("@page".length, openingBrace).trim();
    if (selector !== "" && !isValidPageSelector(selector)) {
      return null;
    }
    return new CSSPageRule(
      selector,
      source.slice(openingBrace + 1, -1).trim(),
      sheet,
      parentRule,
    );
  }
  if (/^@counter-style\b/iu.test(source) && hasBalancedBlock(source)) {
    const openingBrace = source.indexOf("{");
    const name = source.slice("@counter-style".length, openingBrace).trim();
    return isCSSIdentifier(name)
      ? new CSSCounterStyleRule(
          name,
          source.slice(openingBrace + 1, -1).trim(),
          sheet,
          parentRule,
        )
      : null;
  }
  if (/^@font-feature-values\b/iu.test(source) && hasBalancedBlock(source)) {
    const openingBrace = source.indexOf("{");
    const fontFamily = source
      .slice("@font-feature-values".length, openingBrace)
      .trim();
    return fontFamily === ""
      ? null
      : new CSSFontFeatureValuesRule(
          fontFamily,
          source.slice(openingBrace + 1, -1).trim(),
          sheet,
          parentRule,
        );
  }
  if (parentRule === null && /^@namespace\b/iu.test(source)) {
    return parseNamespaceRule(source, sheet);
  }
  if (source.startsWith("@") && hasBalancedBlock(source)) {
    return new CSSRule(source, sheet, parentRule);
  }
  const parsed = parseStyleRule(source);
  return parsed === null
    ? null
    : new CSSStyleRule(parsed.selector, parsed.declarations, sheet, parentRule);
}

function parseNamespaceRule(
  source: string,
  sheet: CSSStyleSheet | null,
): CSSNamespaceRule | null {
  if (!/;\s*$/u.test(source)) {
    return null;
  }
  const prelude = source
    .replace(/^@namespace\s*/iu, "")
    .replace(/;\s*$/u, "")
    .trim();
  const match =
    /^(?:(-?[_a-z][-_a-z0-9]*)\s+)?(?:url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]+))\s*\)|"([^"]*)"|'([^']*)')$/iu.exec(
      prelude,
    );
  if (match === null) {
    return null;
  }
  const prefix = match[1] ?? "";
  const namespaceURI =
    match[2] ?? match[3] ?? match[4] ?? match[5] ?? match[6] ?? "";
  return new CSSNamespaceRule(namespaceURI, prefix, sheet);
}

function validateTopLevelRuleInsertion(
  rules: readonly CSSRule[],
  rule: CSSRule,
  index: number,
): void {
  const before = rules.slice(0, index);
  const after = rules.slice(index);
  if (rule instanceof CSSImportRule) {
    if (
      before.some(
        (existing) =>
          !(existing instanceof CSSImportRule) &&
          !(existing instanceof CSSNamespaceRule),
      ) ||
      before.some((existing) => existing instanceof CSSNamespaceRule)
    ) {
      throw new DOMException(
        "An import rule cannot be inserted at this position",
        "HierarchyRequestError",
      );
    }
    return;
  }
  if (rule instanceof CSSNamespaceRule) {
    if (
      before.some(
        (existing) =>
          !(existing instanceof CSSImportRule) &&
          !(existing instanceof CSSNamespaceRule),
      ) ||
      after.some((existing) => existing instanceof CSSImportRule)
    ) {
      throw new DOMException(
        "A namespace rule cannot be inserted at this position",
        "InvalidStateError",
      );
    }
    return;
  }
  if (
    after.some(
      (existing) =>
        existing instanceof CSSImportRule ||
        existing instanceof CSSNamespaceRule,
    )
  ) {
    throw new DOMException(
      "A style rule cannot precede import or namespace rules",
      "HierarchyRequestError",
    );
  }
}

function parseKeyframeRuleList(
  source: string,
  sheet: CSSStyleSheet | null,
  parentRule: CSSKeyframesRule,
): CSSKeyframeRule[] {
  const rules: CSSKeyframeRule[] = [];
  let start = 0;
  let depth = 0;
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === "{") {
      depth += 1;
    } else if (source[index] === "}") {
      depth -= 1;
      if (depth === 0) {
        const rule = parseKeyframeRule(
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

function parseKeyframeRule(
  source: string,
  sheet: CSSStyleSheet | null,
  parentRule: CSSKeyframesRule,
): CSSKeyframeRule | null {
  if (!hasBalancedBlock(source)) {
    return null;
  }
  const openingBrace = source.indexOf("{");
  const keyText = serializeKeyframeSelector(source.slice(0, openingBrace));
  return keyText === null
    ? null
    : new CSSKeyframeRule(
        keyText,
        source.slice(openingBrace + 1, -1).trim(),
        sheet,
        parentRule,
      );
}

function serializeKeyframeSelector(source: string): string | null {
  const selectors = source.split(",").map((selector) => selector.trim());
  if (selectors.length === 0 || selectors.some((selector) => selector === "")) {
    return null;
  }
  const serialized: string[] = [];
  for (const selector of selectors) {
    const lower = selector.toLowerCase();
    if (lower === "from") {
      serialized.push("0%");
      continue;
    }
    if (lower === "to") {
      serialized.push("100%");
      continue;
    }
    const match = /^([+-]?(?:(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?))%$/iu.exec(
      selector,
    );
    if (match === null) {
      return null;
    }
    const percentage = Number(match[1]);
    if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
      return null;
    }
    serialized.push(`${String(percentage)}%`);
  }
  return serialized.join(", ");
}

function serializeKeyframesName(source: string): string | null {
  const name = source.trim();
  const stringMatch = /^(?:"([^"]*)"|'([^']*)')$/u.exec(name);
  if (stringMatch !== null) {
    const value = stringMatch[1] ?? stringMatch[2] ?? "";
    return isCSSIdentifier(value) ? value : name;
  }
  return isCSSIdentifier(name) ? name : null;
}

function isCSSIdentifier(value: string): boolean {
  return /^-?(?:[_a-z]|[^\0-\x7f])(?:[_a-z0-9-]|[^\0-\x7f])*$/iu.test(value);
}

function isValidPageSelector(value: string): boolean {
  return value
    .split(",")
    .map((selector) => selector.trim())
    .every(
      (selector) =>
        selector !== "" &&
        /^(?:[-_a-z][-_a-z0-9]*)?(?::(?:left|right|first|blank))*$/iu.test(
          selector,
        ),
    );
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
  if (selector.startsWith("@") || !isValidStyleRuleSelector(selector)) {
    return null;
  }
  return {
    selector,
    declarations: source.slice(openingBrace + 1, -1).trim(),
  };
}

function isValidStyleRuleSelector(selector: string): boolean {
  if (
    selector === "" ||
    /[{};]/u.test(selector) ||
    /(^|,)\s*(?:[!0-9]|$)/u.test(selector)
  ) {
    return false;
  }
  let parenthesisDepth = 0;
  let bracketDepth = 0;
  for (const character of selector) {
    if (character === "(") {
      parenthesisDepth += 1;
    } else if (character === ")") {
      parenthesisDepth -= 1;
    } else if (character === "[") {
      bracketDepth += 1;
    } else if (character === "]") {
      bracketDepth -= 1;
    }
    if (parenthesisDepth < 0 || bracketDepth < 0) {
      return false;
    }
  }
  return parenthesisDepth === 0 && bracketDepth === 0;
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
