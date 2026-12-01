import type { CSSComputedValues, Document, Node } from "@palim/core";
import {
  computedStyle,
  DOMRect,
  Element,
  setDocumentGeometryProvider,
  setDocumentRenderedTextProvider,
  Text,
} from "@palim/core";

export interface LayoutViewport {
  readonly width: number;
  readonly height: number;
}
export interface CSSBoxFragment {
  readonly element: Element;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly baseline: number;
}
export interface CSSUsedValues {
  readonly width: number;
  readonly height: number;
  readonly marginTop: number;
  readonly marginRight: number;
  readonly marginBottom: number;
  readonly marginLeft: number;
  readonly top: number | null;
  readonly right: number | null;
  readonly bottom: number | null;
  readonly left: number | null;
}
export interface DocumentLayout {
  readonly viewport: LayoutViewport;
  fragments(element: Element): readonly CSSBoxFragment[];
  clientRects(element: Element): readonly DOMRect[];
  elementsFromPoint(x: number, y: number): readonly Element[];
  renderedText(element: Element): string | null;
  usedValues(element: Element): CSSUsedValues | null;
}

const DOCUMENT_LAYOUTS = new WeakMap<Document, DocumentLayout>();

class LiveDocumentLayout implements DocumentLayout {
  constructor(
    readonly document: Document,
    readonly viewport: LayoutViewport,
  ) {}

  fragments(element: Element): readonly CSSBoxFragment[] {
    return layoutDocument(this.document, this.viewport).fragments(element);
  }

  clientRects(element: Element): readonly DOMRect[] {
    return layoutDocument(this.document, this.viewport).clientRects(element);
  }

  elementsFromPoint(x: number, y: number): readonly Element[] {
    return layoutDocument(this.document, this.viewport).elementsFromPoint(x, y);
  }

  renderedText(element: Element): string | null {
    return layoutDocument(this.document, this.viewport).renderedText(element);
  }

  usedValues(element: Element): CSSUsedValues | null {
    return layoutDocument(this.document, this.viewport).usedValues(element);
  }
}

export function updateDocumentLayout(
  document: Document,
  viewport: LayoutViewport,
): DocumentLayout {
  const layout = new LiveDocumentLayout(document, viewport);
  DOCUMENT_LAYOUTS.set(document, layout);
  setDocumentGeometryProvider(document, {
    clientRects: (element) => layout.clientRects(element),
    elementsFromPoint: (x, y) => layout.elementsFromPoint(x, y),
    offsetSize: (element) => {
      const fragments = layout.fragments(element);
      if (fragments.length === 0) {
        return null;
      }
      let left = Infinity;
      let right = -Infinity;
      let top = Infinity;
      let bottom = -Infinity;
      for (const { x, y, width, height } of fragments) {
        left = Math.min(left, x);
        right = Math.max(right, x + width);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + height);
      }
      return { width: right - left, height: bottom - top };
    },
  });
  setDocumentRenderedTextProvider(document, {
    renderedText: (element) => layout.renderedText(element),
  });
  return layout;
}

export function documentLayout(document: Document): DocumentLayout | null {
  return DOCUMENT_LAYOUTS.get(document) ?? null;
}

class LayoutResult implements DocumentLayout {
  readonly #values = new Map<Element, CSSBoxFragment[]>();
  readonly #usedValues = new Map<Element, CSSUsedValues>();
  constructor(
    readonly document: Document,
    readonly viewport: LayoutViewport,
  ) {}
  add(value: CSSBoxFragment): void {
    const values = this.#values.get(value.element) ?? [];
    values.push(value);
    this.#values.set(value.element, values);
  }
  fragments(element: Element): readonly CSSBoxFragment[] {
    return this.#values.get(element) ?? [];
  }
  setUsedValues(element: Element, values: CSSUsedValues): void {
    this.#usedValues.set(element, values);
  }
  usedValues(element: Element): CSSUsedValues | null {
    return this.#usedValues.get(element) ?? null;
  }
  renderedText(element: Element): string | null {
    if (this.fragments(element).length === 0) {
      return null;
    }
    return collectRenderedText(element);
  }
  clientRects(element: Element): readonly DOMRect[] {
    return this.fragments(element).map(
      ({ x, y, width, height }) => new DOMRect(x, y, width, height),
    );
  }
  elementsFromPoint(x: number, y: number): readonly Element[] {
    if (x < 0 || y < 0 || x > this.viewport.width || y > this.viewport.height) {
      return [];
    }
    const root = this.document.documentElement;
    if (root === null) {
      return [];
    }
    const result: Element[] = [];
    this.#collectHitElements(root, x, y, result);
    if (!result.includes(root)) {
      result.push(root);
    }
    return result;
  }
  #collectHitElements(
    element: Element,
    x: number,
    y: number,
    result: Element[],
  ): void {
    const children = [...element.children];
    for (let index = children.length - 1; index >= 0; index -= 1) {
      const child = children[index];
      if (child !== undefined) {
        this.#collectHitElements(child, x, y, result);
      }
    }
    if (
      this.fragments(element).some(
        (fragment) =>
          fragment.width > 0 &&
          fragment.height > 0 &&
          x >= fragment.x &&
          x < fragment.x + fragment.width &&
          y >= fragment.y &&
          y < fragment.y + fragment.height,
      )
    ) {
      result.push(element);
    }
  }
}

interface FontMetrics {
  readonly ascent: number;
  readonly descent: number;
  readonly lineGap: number;
  advance(text: string): number;
}
class BuiltinFontMetrics implements FontMetrics {
  readonly ascent: number;
  readonly descent: number;
  readonly lineGap: number;
  constructor(readonly size: number) {
    this.ascent = size * 0.8;
    this.descent = size * 0.2;
    this.lineGap = size * 0.2;
  }
  advance(text: string): number {
    let result = 0;
    for (const character of text) {
      result += /\s/u.test(character)
        ? this.size * 0.25
        : (character.codePointAt(0) ?? 0) > 0xff
          ? this.size
          : this.size * 0.5;
    }
    return result;
  }
}

export function layoutDocument(
  document: Document,
  viewport: LayoutViewport,
): DocumentLayout {
  const result = new LayoutResult(document, viewport);
  if (document.documentElement !== null) {
    layoutBlock(
      document.documentElement,
      0,
      0,
      viewport.width,
      viewport.height,
      result,
    );
  }
  return result;
}

function layoutBlock(
  element: Element,
  x: number,
  y: number,
  availableWidth: number,
  availableHeight: number | undefined,
  result: LayoutResult,
): number {
  const style = computedStyle(element);
  if (style.display === "none") {
    return 0;
  }
  const padding = edges(style, "padding", availableWidth);
  const border = borderEdges(style);
  const horizontalEdges =
    padding.left + padding.right + border.left + border.right;
  const specifiedWidth = usedLength(styleValue(style, "width"), availableWidth);
  const frameWidth = iframeFallbackSize(element, "width", availableWidth);
  const width = clampSize(
    contentBoxSize(specifiedWidth, horizontalEdges, style["box-sizing"]) ??
      frameWidth ??
      Math.max(0, availableWidth - horizontalEdges),
    contentBoxSize(
      usedLength(styleValue(style, "min-width"), availableWidth),
      horizontalEdges,
      style["box-sizing"],
    ),
    contentBoxSize(
      usedLength(styleValue(style, "max-width"), availableWidth),
      horizontalEdges,
      style["box-sizing"],
    ),
  );
  const margin = usedMargins(
    style,
    availableWidth,
    width + padding.left + padding.right + border.left + border.right,
  );
  const boxX = x + margin.left;
  const contentX = boxX + border.left + padding.left;
  const contentY = y + margin.top + border.top + padding.top;
  const verticalEdges =
    padding.top + padding.bottom + border.top + border.bottom;
  const specifiedHeight = contentBoxSize(
    usedLength(styleValue(style, "height"), availableHeight),
    verticalEdges,
    style["box-sizing"],
  );
  const childrenHeight = layoutChildren(
    element,
    contentX,
    contentY,
    width,
    specifiedHeight ?? availableHeight,
    result,
  );
  const contentHeight = clampSize(
    specifiedHeight ??
      iframeFallbackSize(element, "height", availableHeight) ??
      childrenHeight,
    contentBoxSize(
      usedLength(styleValue(style, "min-height"), availableHeight),
      verticalEdges,
      style["box-sizing"],
    ),
    contentBoxSize(
      usedLength(styleValue(style, "max-height"), availableHeight),
      verticalEdges,
      style["box-sizing"],
    ),
  );
  const boxWidth =
    width + padding.left + padding.right + border.left + border.right;
  const boxHeight =
    contentHeight + padding.top + padding.bottom + border.top + border.bottom;
  const metrics = fontMetrics(element);
  result.add({
    element,
    x: boxX,
    y: y + margin.top,
    width: boxWidth,
    height: boxHeight,
    baseline: contentY + metrics.ascent,
  });
  result.setUsedValues(element, {
    width,
    height: contentHeight,
    marginTop: margin.top,
    marginRight: margin.right,
    marginBottom: margin.bottom,
    marginLeft: margin.left,
    ...usedInsets(style, availableWidth, availableHeight),
  });
  return margin.top + boxHeight + margin.bottom;
}

function layoutChildren(
  element: Element,
  x: number,
  y: number,
  width: number,
  height: number | undefined,
  result: LayoutResult,
): number {
  let cursorY = y;
  let cursorX = x;
  let lineHeight = 0;
  for (const node of element.childNodes) {
    if (node.nodeType === 1) {
      const child = node as Element;
      const style = computedStyle(child);
      if (style.display === "none") {
        continue;
      }
      if (style.display === "block") {
        if (cursorX !== x) {
          cursorY += lineHeight;
          cursorX = x;
          lineHeight = 0;
        }
        cursorY += layoutBlock(child, x, cursorY, width, height, result);
        continue;
      }
      const metrics = fontMetrics(child);
      const frameWidth = iframeFallbackSize(child, "width", width);
      const frameHeight = iframeFallbackSize(child, "height", height);
      const childWidth =
        frameWidth === null
          ? metrics.advance(
              normalizeText(child.textContent ?? "", whiteSpaceValue(style)),
            )
          : (usedLength(styleValue(style, "width"), width) ?? frameWidth);
      const childHeight =
        frameHeight === null
          ? usedLineHeight(styleValue(style, "line-height"), metrics)
          : (usedLength(styleValue(style, "height"), height) ?? frameHeight);
      if (cursorX > x && cursorX + childWidth > x + width) {
        cursorY += lineHeight;
        cursorX = x;
        lineHeight = 0;
      }
      result.add({
        element: child,
        x: cursorX,
        y: cursorY,
        width: childWidth,
        height: childHeight,
        baseline: cursorY + metrics.ascent,
      });
      result.setUsedValues(child, {
        width: childWidth,
        height: childHeight,
        marginTop: 0,
        marginRight: 0,
        marginBottom: 0,
        marginLeft: 0,
        ...usedInsets(style, width, height),
      });
      cursorX += childWidth;
      lineHeight = Math.max(lineHeight, childHeight);
    } else if (node.nodeType === 3) {
      const whiteSpace = whiteSpaceValue(computedStyle(element));
      if (
        whiteSpace !== "pre" &&
        whiteSpace !== "pre-wrap" &&
        (node.nodeValue ?? "").trim() === ""
      ) {
        continue;
      }
      const metrics = fontMetrics(element);
      const text = normalizeText(node.nodeValue ?? "", whiteSpace);
      for (const segment of text.match(/\S+\s*|\s+/gu) ?? []) {
        const advance = metrics.advance(segment);
        if (cursorX > x && cursorX + advance > x + width) {
          cursorY += lineHeight;
          cursorX = x;
          lineHeight = 0;
        }
        cursorX += advance;
        lineHeight = Math.max(
          lineHeight,
          usedLineHeight(
            styleValue(computedStyle(element), "line-height"),
            metrics,
          ),
        );
      }
    }
  }
  return cursorY + lineHeight - y;
}

function fontMetrics(element: Element): FontMetrics {
  return new BuiltinFontMetrics(
    length(styleValue(computedStyle(element), "font-size")) ?? 16,
  );
}
function usedLineHeight(value: string, metrics: FontMetrics): number {
  return length(value) ?? metrics.ascent + metrics.descent + metrics.lineGap;
}
function normalizeText(value: string, whiteSpace: string): string {
  return whiteSpace === "pre" || whiteSpace === "pre-wrap"
    ? value
    : value.replace(/\s+/gu, " ");
}
function length(value: string): number | null {
  const match = /^(-?(?:\d+|\d*\.\d+))px$/u.exec(value);
  return match?.[1] === undefined ? null : Number(match[1]);
}
function edges(
  style: CSSComputedValues,
  prefix: "margin" | "padding",
  percentageBasis?: number,
) {
  return {
    top: usedLength(styleValue(style, `${prefix}-top`), percentageBasis) ?? 0,
    right:
      usedLength(styleValue(style, `${prefix}-right`), percentageBasis) ?? 0,
    bottom:
      usedLength(styleValue(style, `${prefix}-bottom`), percentageBasis) ?? 0,
    left: usedLength(styleValue(style, `${prefix}-left`), percentageBasis) ?? 0,
  };
}

function usedMargins(
  style: CSSComputedValues,
  availableWidth: number,
  borderBoxWidth: number,
) {
  const margin = edges(style, "margin", availableWidth);
  const leftAuto = style["margin-left"] === "auto";
  const rightAuto = style["margin-right"] === "auto";
  const remaining = Math.max(
    0,
    availableWidth - borderBoxWidth - margin.left - margin.right,
  );
  if (leftAuto && rightAuto) {
    margin.left = remaining / 2;
    margin.right = remaining / 2;
  } else if (leftAuto) {
    margin.left = remaining;
  } else if (rightAuto) {
    margin.right = remaining;
  }
  return margin;
}

function usedLength(value: string, percentageBasis?: number): number | null {
  const pixels = length(value);
  if (pixels !== null) {
    return pixels;
  }
  const percentage = /^(-?(?:\d+|\d*\.\d+))%$/u.exec(value)?.[1];
  return percentage === undefined || percentageBasis === undefined
    ? null
    : (Number(percentage) / 100) * percentageBasis;
}

function iframeFallbackSize(
  element: Element,
  dimension: "width" | "height",
  percentageBasis?: number,
): number | null {
  if (
    element.localName !== "iframe" ||
    element.namespaceURI !== "http://www.w3.org/1999/xhtml"
  ) {
    return null;
  }
  const value = element.getAttribute(dimension)?.trimStart() ?? "";
  const match = /^(\d+(?:\.\d*)?|\.\d+)(%?)/u.exec(value);
  if (match !== null) {
    const size = Number(match[1]);
    if (Number.isFinite(size)) {
      if (match[2] !== "%") {
        return size;
      }
      if (percentageBasis !== undefined) {
        return (size / 100) * percentageBasis;
      }
    }
  }
  return dimension === "width" ? 300 : 150;
}

function contentBoxSize(
  value: number | null,
  edges: number,
  boxSizing: string,
): number | null {
  return value === null
    ? null
    : Math.max(0, boxSizing === "border-box" ? value - edges : value);
}

function clampSize(
  value: number,
  minimum: number | null,
  maximum: number | null,
): number {
  return Math.max(
    minimum ?? 0,
    Math.min(value, maximum ?? Number.POSITIVE_INFINITY),
  );
}

function usedInsets(
  style: CSSComputedValues,
  horizontalBasis: number,
  verticalBasis: number | undefined,
): Pick<CSSUsedValues, "top" | "right" | "bottom" | "left"> {
  let left = usedLength(style.left, horizontalBasis);
  let right = usedLength(style.right, horizontalBasis);
  let top = usedLength(style.top, verticalBasis);
  let bottom = usedLength(style.bottom, verticalBasis);
  if (style.position === "relative" || style.position === "sticky") {
    if (left !== null && right === null) {
      right = -left;
    } else if (left === null && right !== null) {
      left = -right;
    }
    if (top !== null && bottom === null) {
      bottom = -top;
    } else if (top === null && bottom !== null) {
      top = -bottom;
    }
  }
  return { top, right, bottom, left };
}

function borderEdges(style: CSSComputedValues) {
  return {
    top: visibleBorderWidth(style, "top"),
    right: visibleBorderWidth(style, "right"),
    bottom: visibleBorderWidth(style, "bottom"),
    left: visibleBorderWidth(style, "left"),
  };
}

function visibleBorderWidth(
  style: CSSComputedValues,
  side: "top" | "right" | "bottom" | "left",
): number {
  const borderStyle = style[`border-${side}-style`];
  return borderStyle === "none" || borderStyle === "hidden"
    ? 0
    : (length(styleValue(style, `border-${side}-width`)) ?? 0);
}

function styleValue(
  style: CSSComputedValues,
  property: keyof CSSComputedValues,
): string {
  const value = style[property];
  if (value === undefined) {
    throw new Error(`Missing computed value for ${property}`);
  }
  return value;
}

function whiteSpaceValue(style: CSSComputedValues): string {
  const collapse = styleValue(style, "white-space-collapse");
  const wrap = styleValue(style, "text-wrap-mode");
  if (collapse === "preserve") {
    return wrap === "nowrap" ? "pre" : "pre-wrap";
  }
  if (collapse === "preserve-breaks") {
    return "pre-line";
  }
  return wrap === "nowrap" ? "nowrap" : "normal";
}

function collectRenderedText(element: Element): string {
  const output = new RenderedTextOutput();
  appendRenderedNode(element, output, true);
  return output.value();
}

class RenderedTextOutput {
  #value = "";
  #pendingSpace = false;

  text(value: string, preserve: boolean, preserveBreaks: boolean): void {
    const normalized = value.replaceAll("\r\n", "\n").replaceAll("\r", "\n");
    if (preserve) {
      this.#flushSpace();
      this.#value += normalized;
      return;
    }
    for (const character of normalized) {
      if (/\s/u.test(character)) {
        if (preserveBreaks && character === "\n") {
          this.break(1);
        } else if (this.#value !== "" && !this.#value.endsWith("\n")) {
          this.#pendingSpace = true;
        }
      } else {
        this.#flushSpace();
        this.#value += character;
      }
    }
  }

  break(count: number): void {
    this.#pendingSpace = false;
    this.#value = this.#value.replace(/[ \t]+$/u, "");
    if (this.#value === "") {
      return;
    }
    const current = /\n+$/u.exec(this.#value)?.[0].length ?? 0;
    this.#value += "\n".repeat(Math.max(0, count - current));
  }

  tab(): void {
    this.#pendingSpace = false;
    if (this.#value !== "" && !/[\n\t]$/u.test(this.#value)) {
      this.#value += "\t";
    }
  }

  value(): string {
    return this.#value.replace(/\n+$/u, "");
  }

  #flushSpace(): void {
    if (this.#pendingSpace) {
      this.#value += " ";
      this.#pendingSpace = false;
    }
  }
}

function appendRenderedNode(
  node: Node,
  output: RenderedTextOutput,
  isRoot = false,
): void {
  if (node instanceof Text) {
    const parent = node.parentElement;
    if (parent === null) {
      return;
    }
    const style = computedStyle(parent);
    if (style.visibility !== "visible") {
      return;
    }
    const whiteSpace = whiteSpaceValue(style);
    output.text(
      transformText(node.data, styleValue(style, "text-transform")),
      whiteSpace === "pre" || whiteSpace === "pre-wrap",
      whiteSpace === "pre-line",
    );
    return;
  }
  if (!(node instanceof Element)) {
    return;
  }
  const style = computedStyle(node);
  if (style.display === "none") {
    return;
  }
  if (node.localName === "br") {
    output.break(1);
    return;
  }
  const block = !isRoot && isBlockDisplay(style.display);
  if (block) {
    output.break(node.localName === "p" ? 2 : 1);
  }
  for (const child of node.childNodes) {
    appendRenderedNode(child, output);
  }
  if (style.display.includes("table-cell")) {
    output.tab();
  } else if (style.display.includes("table-row")) {
    output.break(1);
  } else if (block) {
    output.break(node.localName === "p" ? 2 : 1);
  }
}

function isBlockDisplay(display: string): boolean {
  return /(^| )(block|flow-root|flex|grid|list-item|table)( |$)/u.test(display);
}

function transformText(value: string, transform: string): string {
  if (transform.includes("uppercase")) {
    return value.toUpperCase();
  }
  if (transform.includes("lowercase")) {
    return value.toLowerCase();
  }
  if (transform.includes("capitalize")) {
    return value.replace(
      /(^|\s)(\S)/gu,
      (_match, prefix: string, character: string) =>
        `${prefix}${character.toUpperCase()}`,
    );
  }
  return value;
}
