import type { CSSRuleData } from "@palim/css";
import {
  isValidCSSStyleRuleSelector,
  normalizeCSSKeyframesName,
  parseCSSKeyframeRule,
  parseCSSKeyframeRuleList,
  parseCSSRule,
  parseCSSRuleList,
  serializeCSSKeyframeSelector as serializeKeyframeSelector,
  serializeCSSKeyframesName,
  serializeCSSPageSelector as serializePageSelector,
  serializeCSSSelectorList,
  tokenizeCSS,
} from "@palim/css";

import { bindDOMInterface } from "../dom/binding.js";
import { invalidateStyle } from "../dom/node-implementation.js";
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
import { URL } from "../url/index.js";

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
  readonly #styleSheet: CSSStyleSheet;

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
    this.#styleSheet = createImportedCSSStyleSheet(
      "",
      resolveImportURL(href, parentStyleSheet.baseURL),
      this,
    );
  }

  get styleSheet(): CSSStyleSheet {
    return this.#styleSheet;
  }

  setLoadedStyleSheet(text: string, baseURL: string, originClean = true): void {
    this.#styleSheet.setImportedContents(text, baseURL, originClean);
  }

  override detachFromStyleSheet(): void {
    super.detachFromStyleSheet();
    this.#styleSheet.detachFromImportRule();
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
    if (!isValidCSSStyleRuleSelector(selector)) {
      return;
    }
    try {
      this.selector = serializeCSSSelectorList(
        selector,
        namespaceDeclarations(this.parentStyleSheet),
      );
    } catch {
      return;
    }
    this.updateRuleText();
  }

  override set cssText(value: string) {
    const parsed = parseCSSRule(value, { nested: this.parentRule !== null });
    if (parsed?.kind !== "style") {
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
    this.declarations = this.style.cssText;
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
    super(
      "@page",
      serializePageSelector(selectorText) ?? selectorText,
      declarations,
      parentStyleSheet,
      parentRule,
    );
  }

  get selectorText(): string {
    return this.rulePrelude;
  }

  set selectorText(value: string) {
    const selector = value.trim();
    const serialized = selector === "" ? "" : serializePageSelector(selector);
    if (serialized === null) {
      return;
    }
    this.rulePrelude = serialized;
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
    this.#name = normalizeCSSKeyframesName(name) ?? name;
    this.#rules = parseKeyframeRuleList(block, parentStyleSheet, this);
  }

  get name(): string {
    return this.#name;
  }

  set name(value: string) {
    const name = normalizeCSSKeyframesName(value);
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
    const name = serializeCSSKeyframesName(this.name);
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

export class CSSFontFeatureValuesMap implements Iterable<
  [string, readonly number[]]
> {
  readonly #values = new Map<string, readonly number[]>();

  constructor(
    values: Iterable<readonly [string, readonly number[]]> = [],
    private readonly changed: () => void = () => undefined,
  ) {
    bindDOMInterface(this, this);
    for (const [name, entryValues] of values) {
      this.#values.set(name, [...entryValues]);
    }
  }

  get size(): number {
    return this.#values.size;
  }

  get(name: string): readonly number[] | undefined {
    const values = this.#values.get(name);
    return values === undefined ? undefined : [...values];
  }

  has(name: string): boolean {
    return this.#values.has(name);
  }

  set(name: string, values: number | readonly number[]): this {
    this.#values.set(name, [
      ...(typeof values === "number" ? [values] : values),
    ]);
    this.changed();
    return this;
  }

  delete(name: string): boolean {
    const deleted = this.#values.delete(name);
    if (deleted) {
      this.changed();
    }
    return deleted;
  }

  clear(): void {
    if (this.#values.size === 0) {
      return;
    }
    this.#values.clear();
    this.changed();
  }

  entries(): MapIterator<[string, readonly number[]]> {
    return new Map(
      [...this.#values].map(([name, values]) => [name, [...values]]),
    ).entries();
  }

  keys(): MapIterator<string> {
    return this.#values.keys();
  }

  values(): MapIterator<readonly number[]> {
    return new Map(
      [...this.#values].map(([name, values]) => [name, [...values]]),
    ).values();
  }

  [Symbol.iterator](): MapIterator<[string, readonly number[]]> {
    return this.entries();
  }
}

export class CSSFontFeatureValuesRule extends CSSRule {
  override readonly type = CSSRule.FONT_FEATURE_VALUES_RULE;
  readonly annotation: CSSFontFeatureValuesMap;
  readonly ornaments: CSSFontFeatureValuesMap;
  readonly stylistic: CSSFontFeatureValuesMap;
  readonly swash: CSSFontFeatureValuesMap;
  readonly characterVariant: CSSFontFeatureValuesMap;
  readonly styleset: CSSFontFeatureValuesMap;
  readonly historicalForms: CSSFontFeatureValuesMap;
  #fontFamily: string;

  constructor(
    fontFamily: string,
    block: string,
    parentStyleSheet: CSSStyleSheet | null = null,
    parentRule: CSSRule | null = null,
  ) {
    super("", parentStyleSheet, parentRule);
    this.#fontFamily = fontFamily;
    const parsed = parseFontFeatureValuesBlock(block);
    const map = (name: FontFeatureValuesBlockName) =>
      new CSSFontFeatureValuesMap(parsed.get(name), () => {
        this.ruleChanged();
      });
    this.annotation = map("annotation");
    this.ornaments = map("ornaments");
    this.stylistic = map("stylistic");
    this.swash = map("swash");
    this.characterVariant = map("character-variant");
    this.styleset = map("styleset");
    this.historicalForms = map("historical-forms");
  }

  get fontFamily(): string {
    return this.#fontFamily;
  }

  set fontFamily(value: string) {
    this.#fontFamily = value;
    this.ruleChanged();
  }

  override get cssText(): string {
    const block = serializeFontFeatureValuesBlock(this);
    return block === ""
      ? `@font-feature-values ${this.fontFamily} { }`
      : `@font-feature-values ${this.fontFamily} { ${block} }`;
  }

  private ruleChanged(): void {
    this.parentStyleSheet?.ruleChanged(this);
  }
}

const FONT_FEATURE_VALUES_BLOCK_NAMES = [
  "annotation",
  "ornaments",
  "stylistic",
  "swash",
  "character-variant",
  "styleset",
  "historical-forms",
] as const;
type FontFeatureValuesBlockName =
  (typeof FONT_FEATURE_VALUES_BLOCK_NAMES)[number];

function parseFontFeatureValuesBlock(
  block: string,
): Map<FontFeatureValuesBlockName, [string, readonly number[]][]> {
  const result = new Map<
    FontFeatureValuesBlockName,
    [string, readonly number[]][]
  >();
  const pattern =
    /@(annotation|ornaments|stylistic|swash|character-variant|styleset|historical-forms)\s*\{([^}]*)\}/giu;
  for (const match of block.matchAll(pattern)) {
    const name = (match[1] ?? "").toLowerCase() as FontFeatureValuesBlockName;
    const entries = result.get(name) ?? [];
    for (const declaration of (match[2] ?? "").split(";")) {
      const separator = declaration.indexOf(":");
      if (separator < 0) {
        continue;
      }
      const featureName = declaration.slice(0, separator).trim();
      const values = declaration
        .slice(separator + 1)
        .trim()
        .split(/\s+/u)
        .filter((value) => /^\d+$/u.test(value))
        .map(Number);
      if (featureName !== "" && values.length > 0) {
        entries.push([featureName, values]);
      }
    }
    result.set(name, entries);
  }
  return result;
}

function serializeFontFeatureValuesBlock(
  rule: CSSFontFeatureValuesRule,
): string {
  const maps = {
    annotation: rule.annotation,
    ornaments: rule.ornaments,
    stylistic: rule.stylistic,
    swash: rule.swash,
    "character-variant": rule.characterVariant,
    styleset: rule.styleset,
    "historical-forms": rule.historicalForms,
  } as const;
  return FONT_FEATURE_VALUES_BLOCK_NAMES.flatMap((name) => {
    const declarations = [...maps[name]]
      .map(([featureName, values]) => `${featureName}: ${values.join(" ")};`)
      .join(" ");
    return declarations === "" ? [] : [`@${name} { ${declarations} }`];
  }).join(" ");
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
  baseURL: string | null;
  href: string | null;
  readonly type = "text/css";
  #parentStyleSheet: CSSStyleSheet | null;
  #ownerRule: CSSImportRule | null;
  originClean: boolean;
  readonly styleSetOrder = nextStyleSetOrder++;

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
    this.#ownerRule = ownerRule;
    this.#parentStyleSheet = ownerRule?.parentStyleSheet ?? null;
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

  get parentStyleSheet(): CSSStyleSheet | null {
    return this.#parentStyleSheet;
  }

  get ownerRule(): CSSImportRule | null {
    return this.#ownerRule;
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
    invalidateStyle();
    this.#changeSteps?.();
  }

  removeRule(index = 0): void {
    this.deleteRule(index);
  }

  addRule(
    selector = "undefined",
    block = "undefined",
    optionalIndex?: number,
  ): number {
    let rule = `${selector} { `;
    if (block !== "") {
      rule += `${block} `;
    }
    rule += "}";
    const index = optionalIndex ?? this.#rules.length;
    this.insertRule(rule, index);
    const insertedRule = this.#rules[index];
    if (insertedRule instanceof CSSStyleRule) {
      insertedRule.style.cssText = insertedRule.style.cssText;
    }
    return -1;
  }

  detachFromOwnerNode(): void {
    this.#ownerNode = null;
    this.#ownerText = null;
  }

  detachFromImportRule(): void {
    this.#parentStyleSheet = null;
    this.#ownerRule = null;
  }

  setImportedContents(
    text: string,
    baseURL: string,
    originClean: boolean,
  ): void {
    if (this.#ownerRule === null) {
      return;
    }
    for (const rule of this.#rules) {
      rule.detachFromStyleSheet();
    }
    this.baseURL = baseURL;
    this.href = baseURL;
    this.originClean = originClean;
    this.#rules.splice(0, this.#rules.length, ...parseRuleList(text, this));
    invalidateStyle();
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
    invalidateStyle();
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
    invalidateStyle();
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
    invalidateStyle();
    this.#changeSteps?.();
  }

  replace(text: string): Promise<CSSStyleSheet> {
    return Promise.resolve().then(() => {
      this.replaceSync(text);
      return this;
    });
  }

  ruleChanged(_rule: CSSRule): void {
    invalidateStyle();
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

export interface ConstructedCSSStyleSheetOptions {
  readonly baseURL?: string;
  readonly media?: string;
  readonly disabled?: boolean;
}

export function createConstructedCSSStyleSheet(
  constructorDocument: Document | null,
  options: ConstructedCSSStyleSheetOptions = {},
): CSSStyleSheet {
  let baseURL = constructorDocument?.baseURI ?? null;
  if (options.baseURL !== undefined) {
    let parsed: URL;
    try {
      parsed = new URL(options.baseURL, constructorDocument?.baseURI);
    } catch {
      throw new DOMException(
        "The stylesheet base URL is invalid",
        "NotAllowedError",
      );
    }
    if (parsed.username !== "" || parsed.password !== "") {
      throw new DOMException(
        "The stylesheet base URL must not contain credentials",
        "NotAllowedError",
      );
    }
    baseURL = parsed.href;
  }
  const sheet = new CSSStyleSheet(null, constructorDocument, baseURL);
  sheet.media.mediaText = options.media ?? "";
  sheet.disabled = options.disabled ?? false;
  return sheet;
}

let nextStyleSetOrder = 0;

export function styleSheetSetOrder(sheet: CSSStyleSheet): number {
  return sheet.styleSetOrder;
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

function resolveImportURL(href: string, baseURL: string | null): string {
  try {
    return new URL(href, baseURL ?? undefined).href;
  } catch {
    return href;
  }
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
  invalidateStyle();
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
  return parseCSSRuleList(source, {
    nested: parentRule !== null,
    ignoreImportRules,
  }).flatMap((data) => {
    const rule = createRuleFromData(data, sheet, parentRule);
    return rule === null ? [] : [rule];
  });
}

function createRule(
  source: string,
  sheet: CSSStyleSheet | null,
  parentRule: CSSRule | null = null,
): CSSRule | null {
  const data = parseCSSRule(source, { nested: parentRule !== null });
  return data === null ? null : createRuleFromData(data, sheet, parentRule);
}

function createRuleFromData(
  data: CSSRuleData,
  sheet: CSSStyleSheet | null,
  parentRule: CSSRule | null,
): CSSRule | null {
  switch (data.kind) {
    case "style":
      return new CSSStyleRule(
        data.selector,
        data.declarations,
        sheet,
        parentRule,
      );
    case "import":
      return sheet === null
        ? null
        : new CSSImportRule(
            data.href,
            data.media,
            data.layerName,
            data.supportsText,
            sheet,
          );
    case "group": {
      const constructors = {
        media: CSSMediaRule,
        supports: CSSSupportsRule,
        container: CSSContainerRule,
        scope: CSSScopeRule,
        layer: CSSLayerBlockRule,
      } as const;
      const Constructor = constructors[data.name];
      return new Constructor(data.prelude, data.block, sheet, parentRule);
    }
    case "layer-statement":
      return new CSSLayerStatementRule(data.names, sheet, parentRule);
    case "keyframes":
      return new CSSKeyframesRule(data.name, data.block, sheet, parentRule);
    case "font-face":
      return new CSSFontFaceRule(data.declarations, sheet, parentRule);
    case "page":
      return new CSSPageRule(
        data.selector,
        data.declarations,
        sheet,
        parentRule,
      );
    case "counter-style":
      return new CSSCounterStyleRule(
        data.name,
        data.declarations,
        sheet,
        parentRule,
      );
    case "font-feature-values":
      return new CSSFontFeatureValuesRule(
        data.fontFamily,
        data.declarations,
        sheet,
        parentRule,
      );
    case "namespace":
      return new CSSNamespaceRule(data.namespaceURI, data.prefix, sheet);
    case "unknown":
      return new CSSRule(data.cssText, sheet, parentRule);
  }
}

function namespaceDeclarations(
  sheet: CSSStyleSheet | null,
): Map<string, string> {
  const namespaces = new Map<string, string>();
  if (sheet === null) {
    return namespaces;
  }
  for (const rule of sheet.rulesForStyleComputation()) {
    if (rule instanceof CSSNamespaceRule) {
      namespaces.set(rule.prefix, rule.namespaceURI);
    }
  }
  return namespaces;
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
  return parseCSSKeyframeRuleList(source).map(
    (data) =>
      new CSSKeyframeRule(data.keyText, data.declarations, sheet, parentRule),
  );
}

function parseKeyframeRule(
  source: string,
  sheet: CSSStyleSheet | null,
  parentRule: CSSKeyframesRule,
): CSSKeyframeRule | null {
  const data = parseCSSKeyframeRule(source);
  return data === null
    ? null
    : new CSSKeyframeRule(data.keyText, data.declarations, sheet, parentRule);
}

function serializeStyleRule(selector: string, declarations: string): string {
  return declarations === ""
    ? `${selector} { }`
    : `${selector} { ${declarations} }`;
}

function serializeRules(rules: readonly CSSRule[]): string {
  return rules.map((rule) => rule.cssText).join("\n");
}
