import { CSS_LONGHAND_PROPERTIES } from "@palim/css";
import { describe, expect, it } from "vitest";

import { parseHTML, requireElement } from "../helper/dom.js";
import type { HTMLElement } from "../public-test-api.js";
import { DOMParser } from "../public-test-api.js";

function styledElement(style = ""): HTMLElement {
  return requireElement(
    parseHTML(`<main style="${style}"></main>`),
    "main",
  ) as HTMLElement;
}

describe("HTMLElement style", () => {
  it("exposes the same inline style object on a DOMParser document", () => {
    const document = new DOMParser().parseFromString(
      '<body style="color: red"></body>',
      "text/html",
    );
    const body = document.body as HTMLElement | null;
    expect(body).not.toBeNull();
    if (body === null) {
      return;
    }
    expect(body.style).toBe(body.style);
    expect(body.style.color).toBe("red");
    expect(body.getAttribute("style")).toBe("color: red");
  });

  it("drops unsupported color values and reflects supported changes", () => {
    const element = styledElement(
      "color: red; background-color: #00ff00; color: unknown-color",
    );

    expect(element.style.cssText).toBe(
      "color: red; background-color: rgb(0, 255, 0);",
    );
    expect(element.style.color).toBe("red");
    expect(element.style.backgroundColor).toBe("rgb(0, 255, 0)");

    element.style.color = "transparent";
    element.style.backgroundColor = "blue";

    expect(element.getAttribute("style")).toBe(
      "color: transparent; background-color: blue;",
    );
  });

  it("preserves declaration order and important priority", () => {
    const element = styledElement(
      "unknown: value; display: none; visibility: hidden !important; display: block",
    );

    expect(element.style).toBe(element.style);
    expect(element.style.display).toBe("block");
    expect(element.style.visibility).toBe("hidden");
    expect(element.style.getPropertyPriority("visibility")).toBe("important");
    expect(element.style.length).toBe(2);
    expect(element.style.item(0)).toBe("visibility");
    expect(element.style[1]).toBe("display");

    expect(element.style.removeProperty("visibility")).toBe("hidden");
    expect(element.getAttribute("style")).toBe("display: block;");
  });

  it("keeps the declaration object synchronized with the style attribute", () => {
    const element = styledElement();
    const style = element.style;

    element.setAttribute("style", "display: none; --theme: dark;");
    expect(style.display).toBe("none");
    expect(style.getPropertyValue("--theme")).toBe("dark");

    style.setProperty("visibility", "hidden", "IMPORTANT");
    style.setProperty("display", "invalid-value");
    expect(style.display).toBe("none");
    expect(style.getPropertyPriority("visibility")).toBe("important");

    style.cssText = "float: left; display: grid;";
    expect(style.cssFloat).toBe("left");
    expect(style.float).toBe("left");
    expect(style.display).toBe("grid");
    expect(element.getAttribute("style")).toBe("float: left; display: grid;");

    element.style = "display: flex;";
    expect(style.display).toBe("flex");

    style.cssText = "";
    expect(element.getAttribute("style")).toBe("");
  });

  it("preserves a whitespace-only custom property value", () => {
    const element = styledElement();

    element.style.setProperty("--custom", " ");

    expect(element.style.getPropertyValue("--custom")).toBe(" ");
  });

  it("parses declarations around nested rules and at-rules", () => {
    const element = styledElement();

    element.style.cssText =
      "color: blue; @media screen { color: red; } color: orange;";
    expect(element.style.cssText).toBe("color: orange;");

    element.style.cssText =
      "color: blue; &.nested { color: red; } color: pink; background: orange;";
    expect(element.style.cssText).toBe("color: blue; background: orange;");
  });

  it("exposes registered standard properties through IDL names", () => {
    const element = styledElement();
    const style = element.style as unknown as Record<string, string>;

    style.borderTopColor = "red";
    style.zIndex = "10";

    expect(element.style.getPropertyValue("border-top-color")).toBe("red");
    expect(element.style.getPropertyValue("z-index")).toBe("10");
    expect(element.getAttribute("style")).toBe(
      "border-top-color: red; z-index: 10;",
    );
  });

  it("exposes supported properties through dashed property names", () => {
    const element = styledElement();
    const style = element.style as unknown as Record<string, string>;

    style["background-image"] = "linear-gradient(to right,red,blue)";

    expect(style["background-image"]).toBe(
      "linear-gradient(to right, red, blue)",
    );
  });

  it("canonicalizes named, system, hexadecimal, and functional colors", () => {
    const element = styledElement();

    element.style.color = "RebeccaPurple";
    expect(element.style.color).toBe("rebeccapurple");
    element.style.color = "CanvasText";
    expect(element.style.color).toBe("canvastext");
    element.style.color = "#0f08";
    expect(element.style.color).toBe("rgba(0, 255, 0, 0.533)");
    element.style.color = "rgb(100% 0% 50% / 50%)";
    expect(element.style.color).toBe("rgba(255, 0, 128, 0.5)");
    element.style.color = "hsl(120, 100%, 50%)";
    expect(element.style.color).toBe("rgb(0, 255, 0)");

    element.style.color = "rgb(10%, 0, 0%)";
    expect(element.style.color).toBe("rgb(0, 255, 0)");
  });

  it("serializes font family strings, positions, and outline colors", () => {
    const element = styledElement();

    element.style.setProperty("font-family", '"serif"');
    expect(element.style.getPropertyValue("font-family")).toBe('"serif"');
    element.style.setProperty("background-position", "left -10px top -20%");
    expect(element.style.getPropertyValue("background-position")).toBe(
      "left -10px top -20%",
    );
    element.style.setProperty("outline-color", "invert");
    expect(element.style.getPropertyValue("outline-color")).toBe("invert");
  });

  it("expands and serializes flex declarations", () => {
    const element = styledElement("flex: 0");

    expect(element.style.getPropertyValue("flex-grow")).toBe("0");
    expect(element.style.getPropertyValue("flex-shrink")).toBe("1");
    expect(element.style.getPropertyValue("flex-basis")).toBe("0px");
    expect(element.style.getPropertyValue("flex")).toBe("0 1 0px");
    expect(element.style.cssText).toBe("flex: 0 1 0px;");
  });

  it("expands and serializes four-side shorthands", () => {
    const element = styledElement("padding: 1px 2px 3px; margin: 4px");

    expect(element.style.getPropertyValue("padding-top")).toBe("1px");
    expect(element.style.getPropertyValue("padding-right")).toBe("2px");
    expect(element.style.getPropertyValue("padding-bottom")).toBe("3px");
    expect(element.style.getPropertyValue("padding-left")).toBe("2px");
    expect(element.style.getPropertyValue("padding")).toBe("1px 2px 3px");
    expect(element.style.getPropertyValue("margin")).toBe("4px");

    expect(element.style.removeProperty("padding")).toBe("1px 2px 3px");
    expect(element.style.getPropertyValue("padding-left")).toBe("");
  });

  it("expands and serializes logical and pair shorthands", () => {
    const element = styledElement(
      "margin-block: 1px 2px; padding-inline: 3px; overflow: hidden auto",
    );

    expect(element.style.getPropertyValue("margin-block-start")).toBe("1px");
    expect(element.style.getPropertyValue("margin-block-end")).toBe("2px");
    expect(element.style.getPropertyValue("padding-inline")).toBe("3px");
    expect(element.style.getPropertyValue("overflow-x")).toBe("hidden");
    expect(element.style.getPropertyValue("overflow-y")).toBe("auto");
    expect(element.style.cssText).toBe(
      "margin-block: 1px 2px; padding-inline: 3px; overflow: hidden auto;",
    );
  });

  it("moves updated declarations to the end and preserves intervening logical properties", () => {
    const element = styledElement("margin: 10px; margin-inline-start: 20px");

    element.style.setProperty("margin-bottom", "30px");

    expect(Array.from(element.style)).toEqual([
      "margin-top",
      "margin-right",
      "margin-left",
      "margin-inline-start",
      "margin-bottom",
    ]);
    expect(element.style.cssText).toBe(
      "margin-top: 10px; margin-right: 10px; margin-left: 10px; margin-inline-start: 20px; margin-bottom: 30px;",
    );
  });

  it("expands and serializes border shorthands", () => {
    const element = styledElement(
      "border: 1px solid red; border-top: 2px dashed blue",
    );

    expect(element.style.getPropertyValue("border-right-width")).toBe("1px");
    expect(element.style.getPropertyValue("border-right-style")).toBe("solid");
    expect(element.style.getPropertyValue("border-right-color")).toBe("red");
    expect(element.style.getPropertyValue("border-top")).toBe(
      "2px dashed blue",
    );
    expect(element.style.getPropertyValue("border")).toBe("");
  });

  it("applies background importance to its longhands", () => {
    const element = styledElement(
      "background-color: blue; background: red !important; background-color: green",
    );

    expect(element.style.getPropertyValue("background")).toBe("red");
    expect(element.style.getPropertyValue("background-color")).toBe("red");
    expect(element.style.getPropertyPriority("background")).toBe("important");
    expect(element.style.cssText).toBe("background: red !important;");

    element.style.cssText = "background: var(--theme)";
    expect(element.style.getPropertyValue("background")).toBe("var(--theme)");
    expect(element.style.getPropertyValue("background-position")).toBe("");
  });

  it("applies all to its longhands and excludes direction properties", () => {
    const element = styledElement("direction: rtl; all: revert");

    expect(element.style.getPropertyValue("width")).toBe("revert");
    expect(element.style.getPropertyValue("margin")).toBe("revert");
    expect(element.style.getPropertyValue("direction")).toBe("rtl");
    expect(element.style.getPropertyValue("all")).toBe("revert");

    element.style.setProperty("width", "10px");
    expect(element.style.getPropertyValue("all")).toBe("");

    element.style.setProperty("all", "unset");
    expect(element.style.getPropertyValue("width")).toBe("unset");
    expect(element.style.cssText).toBe("direction: rtl; all: unset;");
    for (const property of CSS_LONGHAND_PROPERTIES) {
      if (property !== "direction" && property !== "unicode-bidi") {
        expect([property, element.style.getPropertyValue(property)]).toEqual([
          property,
          "unset",
        ]);
      }
    }
    expect(element.style.getPropertyValue("all")).toBe("unset");

    expect(element.style.removeProperty("all")).toBe("unset");
    expect(element.style.getPropertyValue("width")).toBe("");
    expect(element.style.getPropertyValue("direction")).toBe("rtl");
  });

  it("preserves custom property case and ignores invalid priority", () => {
    const element = styledElement("--Theme: dark; --theme: light");

    expect(element.style.getPropertyValue("--Theme")).toBe("dark");
    expect(element.style.getPropertyValue("--theme")).toBe("light");
    element.style.setProperty("color", "red", "urgent");
    expect(element.style.color).toBe("");
  });

  it("canonicalizes numeric tokens without changing custom properties", () => {
    const element = styledElement("width: .5%; --length: .5%");

    expect(element.style.getPropertyValue("width")).toBe("0.5%");
    expect(element.style.getPropertyValue("--length")).toBe(".5%");
  });

  it("rejects negative sizes without rewriting the style attribute", () => {
    const element = styledElement("color: inherit");
    const before = element.getAttribute("style");

    element.style.setProperty("width", "-100px");

    expect(element.style.getPropertyValue("width")).toBe("");
    expect(element.getAttribute("style")).toBe(before);
  });

  it("canonicalizes URLs, font family strings, and counter styles", () => {
    const element = styledElement(
      "background-image: url(http://localhost/); font-family: 'Lucida Grande'; content: counter(item, decimal)",
    );

    expect(element.style.getPropertyValue("background-image")).toBe(
      'url("http://localhost/")',
    );
    expect(element.style.getPropertyValue("font-family")).toBe("Lucida Grande");
    expect(element.style.getPropertyValue("content")).toBe("counter(item)");
  });
});
