import type { Document, Element } from "@palim/core";
import {
  computedStyle,
  CSSStyleRule,
  CSSStyleSheet,
  DOMParser,
} from "@palim/core";
import { describe, expect, test } from "vitest";

describe("computedStyle", () => {
  test("updates auto direction while respecting author CSS", () => {
    const document = new DOMParser().parseFromString(
      "<div dir=auto><bdi>English</bdi><span>123 שלום</span></div>",
      "text/html",
    );
    const div = requiredElement(document, "div");
    const span = requiredElement(document, "span");
    expect(div.matches(":dir(rtl)")).toBe(true);
    expect(computedStyle(div).direction).toBe("rtl");

    span.textContent = "123 English";
    expect(div.matches(":dir(ltr)")).toBe(true);
    expect(computedStyle(div).direction).toBe("ltr");
    div.setAttribute("style", "direction: rtl");
    expect(computedStyle(div).direction).toBe("rtl");
    expect(div.matches(":dir(ltr)")).toBe(true);
  });

  test("enumerates every supported longhand and excludes shorthands", () => {
    const document = new DOMParser().parseFromString(
      "<div></div>",
      "text/html",
    );
    const style = computedStyle(requiredElement(document, "div"));

    expect(Object.keys(style)).toContain("block-size");
    expect(Object.keys(style)).toContain("border-block-start-color");
    expect(Object.keys(style)).not.toContain("padding-block");
    expect(Object.keys(style)).not.toContain("border-top");
  });

  test("returns an empty style for invalid and unsupported pseudo-elements", () => {
    const document = new DOMParser().parseFromString(
      "<div id=target></div>",
      "text/html",
    );
    const target = requiredElement(document, "#target");

    expect(computedStyle(target, "::before,")).toEqual({});
    expect(computedStyle(target, "::unknown")).toEqual({});
    expect(computedStyle(target, "::part(name)")).toEqual({});
    expect(computedStyle(target, "not-a-pseudo").display).toBe("block");
  });

  test("cascades pseudo-element rules independently from element rules", () => {
    const document = new DOMParser().parseFromString(
      '<style>#target { color: red } #target::before { color: green; content: "text" }</style><div id=target></div>',
      "text/html",
    );
    const target = requiredElement(document, "#target");

    expect(computedStyle(target).color).toBe("rgb(255, 0, 0)");
    expect(computedStyle(target, ":before").color).toBe("rgb(0, 128, 0)");
    expect(computedStyle(target, "::before").content).toBe('"text"');
  });

  test("resolves pseudo-element percentages from the originating element", () => {
    const document = new DOMParser().parseFromString(
      "<style>#target { width: 100px } #target::before { width: 50% }</style><div id=target></div>",
      "text/html",
    );
    const target = requiredElement(document, "#target");

    expect(computedStyle(target, "::before").width).toBe("50px");
  });

  test("parses functional and escaped pseudo-element identifiers", () => {
    const document = new DOMParser().parseFromString(
      "<style>#target::highlight(name) { color: green }</style><div id=target></div>",
      "text/html",
    );
    const target = requiredElement(document, "#target");

    expect(computedStyle(target, "::highlight( n\\61me )").color).toBe(
      "rgb(0, 128, 0)",
    );
    expect(computedStyle(target, ":bef\\oRE").display).toBe("inline");
  });

  test("applies user-agent display defaults", () => {
    const document = new DOMParser().parseFromString(
      "<main><span>text</span></main>",
      "text/html",
    );

    expect(computedStyle(requiredElement(document, "main")).display).toBe(
      "block",
    );
    expect(computedStyle(requiredElement(document, "span")).display).toBe(
      "inline",
    );
  });

  test("cascades author rules and inline declarations", () => {
    const document = new DOMParser().parseFromString(
      '<style>div { display: block; width: 10px } .item { display: none !important } #target { width: 20px }</style><div id="target" class="item" style="display: inline; width: 30px"></div>',
      "text/html",
    );
    const target = requiredElement(document, "#target");

    expect(computedStyle(target).display).toBe("none");
    expect(computedStyle(target).width).toBe("30px");
  });

  test("resolves background color shorthands to computed colors", () => {
    const document = new DOMParser().parseFromString(
      "<style>html { background: green }</style>",
      "text/html",
    );

    expect(
      computedStyle(requiredElement(document, "html"))["background-color"],
    ).toBe("rgb(0, 128, 0)");
  });

  test("serializes named colors in computed values", () => {
    const document = new DOMParser().parseFromString(
      '<div style="color: yellow"></div>',
      "text/html",
    );

    expect(computedStyle(requiredElement(document, "div")).color).toBe(
      "rgb(255, 255, 0)",
    );
  });

  test("resolves currentcolor and hexadecimal colors", () => {
    const document = new DOMParser().parseFromString(
      '<main style="color: #0f0"><span style="border-top-color: currentcolor; background-color: pink"></span></main>',
      "text/html",
    );
    const span = requiredElement(document, "span");

    expect(computedStyle(span).color).toBe("rgb(0, 255, 0)");
    expect(computedStyle(span)["border-top-color"]).toBe("rgb(0, 255, 0)");
    expect(computedStyle(span)["background-color"]).toBe("rgb(255, 192, 203)");
  });

  test("resolves inherited and CSS-wide values after invalidation", () => {
    const document = new DOMParser().parseFromString(
      '<section style="font-size: 20px"><span style="font-size: inherit"></span></section>',
      "text/html",
    );
    const section = requiredElement(document, "section");
    const span = requiredElement(document, "span");

    expect(computedStyle(span)["font-size"]).toBe("20px");
    section.setAttribute("style", "font-size: 24px");
    expect(computedStyle(span)["font-size"]).toBe("24px");
  });

  test("uses rules inserted through the stylesheet object", () => {
    const document = new DOMParser().parseFromString(
      "<style></style><div></div>",
      "text/html",
    );
    const sheet = document.styleSheets.item(0);
    if (sheet === null) {
      throw new Error("Expected a stylesheet fixture");
    }

    sheet.insertRule("div { display: none }", 0);

    expect(computedStyle(requiredElement(document, "div")).display).toBe(
      "none",
    );
  });

  test("uses style rules nested in grouping rules", () => {
    const document = new DOMParser().parseFromString(
      "<style>@media all { div { color: blue } }</style><div></div>",
      "text/html",
    );
    const target = requiredElement(document, "div");

    expect(computedStyle(target).color).toBe("rgb(0, 0, 255)");
  });

  test("does not use style rules from inactive or unsupported conditions", () => {
    const document = new DOMParser().parseFromString(
      "<style>@media print { div { color: red } } @supports (unknown: value) { div { color: blue } }</style><div></div>",
      "text/html",
    );
    const target = requiredElement(document, "div");

    expect(computedStyle(target).color).toBe("rgb(0, 0, 0)");
  });

  test("uses declaration changes made through a style rule", () => {
    const document = new DOMParser().parseFromString(
      "<style>div { display: block }</style><div></div>",
      "text/html",
    );
    const rule = document.styleSheets.item(0)?.cssRules.item(0);
    if (!(rule instanceof CSSStyleRule)) {
      throw new Error("Expected a CSSStyleRule fixture");
    }

    rule.style.setProperty("display", "none");

    expect(computedStyle(requiredElement(document, "div")).display).toBe(
      "none",
    );
  });

  test("recomputes values after inline style changes", () => {
    const document = new DOMParser().parseFromString(
      '<div style="visibility: hidden; pointer-events: none"></div>',
      "text/html",
    );
    const target = requiredElement(document, "div");

    expect(computedStyle(target).visibility).toBe("hidden");
    expect(computedStyle(target)["pointer-events"]).toBe("none");
    target.setAttribute("style", "visibility: visible; pointer-events: auto");
    expect(computedStyle(target).visibility).toBe("visible");
    expect(computedStyle(target)["pointer-events"]).toBe("auto");
  });

  test("substitutes inherited custom properties", () => {
    const document = new DOMParser().parseFromString(
      '<main style="--accent: green"><span style="color: var(--accent)"></span></main>',
      "text/html",
    );

    expect(computedStyle(requiredElement(document, "span")).color).toBe(
      "rgb(0, 128, 0)",
    );
  });

  test("preserves case-sensitive inline values and custom properties", () => {
    const document = new DOMParser().parseFromString(
      '<div style="--Family: Twisty Tie; font-family: NonGenericFontFamilyName"></div>',
      "text/html",
    );
    const style = computedStyle(requiredElement(document, "div"));

    expect(style["--Family"]).toBe("Twisty Tie");
    expect(style["font-family"]).toBe("NonGenericFontFamilyName");
  });

  test("resolves supported math lengths and computed keywords", () => {
    const document = new DOMParser().parseFromString(
      '<main style="font-size: 20px"><div style="width: calc((2rem + 8px) / 2); height: clamp(10px, 2rem, 50px); font-size: max(1rem, 150%); min-width: auto; border-top-width: thick; outline-color: auto"></div></main>',
      "text/html",
    );
    const style = computedStyle(requiredElement(document, "div"));

    expect(style.width).toBe("20px");
    expect(style.height).toBe("32px");
    expect(style["font-size"]).toBe("30px");
    expect(style["min-width"]).toBe("auto");
    expect(style["border-top-width"]).toBe("5px");
    expect(style["outline-color"]).toBe("rgb(0, 0, 0)");
    expect(Object.keys(style)).not.toContain("src");
  });

  test("resolves nested custom properties and cycle fallbacks", () => {
    const document = new DOMParser().parseFromString(
      '<main style="--base: green; --accent: var(--base); --a: var(--b); --b: var(--a)"><span style="color: var(--accent); background-color: var(--a, pink)"></span></main>',
      "text/html",
    );
    const style = computedStyle(requiredElement(document, "span"));

    expect(style.color).toBe("rgb(0, 128, 0)");
    expect(style["background-color"]).toBe("rgb(255, 192, 203)");
  });

  test("uses stylesheets from an element's shadow root", () => {
    const document = new DOMParser().parseFromString(
      "<body><div></div></body>",
      "text/html",
    );
    const host = requiredElement(document, "div");
    const shadowRoot = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = "span { visibility: hidden }";
    const target = document.createElement("span");
    shadowRoot.append(style, target);

    expect(computedStyle(target).visibility).toBe("hidden");
  });

  test("cascades adopted stylesheets after tree stylesheets", () => {
    const document = new DOMParser().parseFromString(
      "<style>div { color: red }</style><div></div>",
      "text/html",
    );
    const sheet = new CSSStyleSheet(null, document);
    sheet.replaceSync("div { color: green }");

    document.adoptedStyleSheets = [sheet];

    expect(computedStyle(requiredElement(document, "div")).color).toBe(
      "rgb(0, 128, 0)",
    );
  });

  test("uses the first titled stylesheet set and persistent stylesheets", () => {
    const document = new DOMParser().parseFromString(
      '<style>div { display: block }</style><style title="preferred">div { color: green }</style><style title="alternate">div { color: red }</style><div></div>',
      "text/html",
    );
    const target = requiredElement(document, "div");

    expect(computedStyle(target).display).toBe("block");
    expect(computedStyle(target).color).toBe("rgb(0, 128, 0)");
  });

  test("returns no computed declarations for detached subtrees", () => {
    const document = new DOMParser().parseFromString(
      "<div></div>",
      "text/html",
    );
    const target = document.createElement("span");
    target.setAttribute("style", "color: red");

    expect(computedStyle(target)).toEqual({});
  });
});

function requiredElement(document: Document, selector: string): Element {
  const element = document.querySelector(selector);
  if (element === null) {
    throw new TypeError(`Missing test element: ${selector}`);
  }
  return element;
}
