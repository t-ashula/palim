import { describe, expect, it } from "vitest";

import type { HTMLElement, HTMLSlotElement } from "../../src/html-elements.js";
import { parseHTML } from "../helper/dom.js";
import { MutationObserver } from "../public-test-api.js";

describe("slot assignment", () => {
  it("notifies only effective assignments and delivers them after observers", async () => {
    const document = parseHTML();
    const host = document.createElement("div");
    const root = host.attachShadow({ mode: "open", slotAssignment: "manual" });
    const slot = document.createElement("slot") as HTMLSlotElement;
    const node = document.createElement("span");
    const notifications: string[] = [];
    root.append(slot);
    slot.addEventListener("slotchange", () => notifications.push("slot"));
    const observer = new MutationObserver(() => {
      notifications.push("observer");
    });
    observer.observe(host, { childList: true });

    slot.assign(node);
    await Promise.resolve();
    expect(notifications).toEqual([]);

    host.append(node);
    await Promise.resolve();
    expect(notifications).toEqual(["observer", "slot"]);

    slot.remove();
    await Promise.resolve();
    expect(notifications).toEqual(["observer", "slot", "slot"]);
    expect(node.assignedSlot).toBeNull();
    host.append(document.createElement("span"));
    await Promise.resolve();
    expect(notifications).toEqual(["observer", "slot", "slot", "observer"]);
  });
  it("assigns slottables manually and moves an assignment between slots", () => {
    const document = parseHTML();
    const host = document.createElement("div");
    const shadowRoot = host.attachShadow({
      mode: "open",
      slotAssignment: "manual",
    });
    const first = document.createElement("slot") as HTMLSlotElement;
    const second = document.createElement("slot") as HTMLSlotElement;
    const one = document.createElement("p") as HTMLElement;
    const two = document.createTextNode("two");
    shadowRoot.append(first, second);
    host.append(one, two);

    first.assign(two, one, two);

    expect(shadowRoot.slotAssignment).toBe("manual");
    expect(first.assignedNodes()).toEqual([two, one]);
    expect(one.assignedSlot === first).toBe(true);
    expect(two.assignedSlot === first).toBe(true);

    second.assign(one);

    expect(first.assignedNodes()).toEqual([two]);
    expect(second.assignedNodes()).toEqual([one]);
    expect(one.assignedSlot === second).toBe(true);
  });

  it("preserves manual assignment while slots and slottables are detached", () => {
    const document = parseHTML();
    const host = document.createElement("div");
    const shadowRoot = host.attachShadow({
      mode: "open",
      slotAssignment: "manual",
    });
    const slot = document.createElement("slot") as HTMLSlotElement;
    const slottable = document.createElement("p") as HTMLElement;

    slot.assign(slottable);
    expect(slot.assignedNodes()).toHaveLength(0);

    shadowRoot.append(slot);
    host.append(slottable);
    expect(slot.assignedNodes()).toHaveLength(1);
    expect(slot.assignedNodes()[0] === slottable).toBe(true);
    expect(slottable.assignedSlot === slot).toBe(true);

    slottable.remove();
    expect(slot.assignedNodes()).toHaveLength(0);
    expect(slottable.assignedSlot).toBeNull();

    host.append(slottable);
    expect(slot.assignedNodes()).toHaveLength(1);
    expect(slot.assignedNodes()[0] === slottable).toBe(true);
    expect(slottable.assignedSlot === slot).toBe(true);
  });

  it("signals manual assignment changes asynchronously", async () => {
    const document = parseHTML();
    const host = document.createElement("div");
    const shadowRoot = host.attachShadow({
      mode: "open",
      slotAssignment: "manual",
    });
    const slot = document.createElement("slot") as HTMLSlotElement;
    const slottable = document.createElement("p") as HTMLElement;
    shadowRoot.append(slot);
    host.append(slottable);
    let changes = 0;
    slot.addEventListener("slotchange", () => {
      changes += 1;
    });

    slot.assign(slottable);
    expect(changes).toBe(0);
    await Promise.resolve();
    expect(changes).toBe(1);

    slot.assign(slottable, slottable);
    await Promise.resolve();
    expect(changes).toBe(1);

    slot.assign();
    await Promise.resolve();
    expect(changes).toBe(2);
  });

  it("signals the previous slot when reassigned to a disconnected slot", async () => {
    const document = parseHTML();
    const host = document.createElement("div");
    const shadowRoot = host.attachShadow({
      mode: "open",
      slotAssignment: "manual",
    });
    const connected = document.createElement("slot") as HTMLSlotElement;
    const disconnected = document.createElement("slot") as HTMLSlotElement;
    const slottable = document.createElement("p") as HTMLElement;
    shadowRoot.append(connected);
    host.append(slottable);
    connected.assign(slottable);
    await Promise.resolve();
    let changes = 0;
    connected.addEventListener("slotchange", () => {
      changes += 1;
    });

    disconnected.assign(slottable);
    await Promise.resolve();

    expect(changes).toBe(1);
    expect(connected.assignedNodes()).toHaveLength(0);
    expect(slottable.assignedSlot).toBeNull();
  });

  it("updates named slot assignment across atomic moves", async () => {
    const document = parseHTML();
    const host = document.createElement("div");
    const shadowRoot = host.attachShadow({ mode: "open" });
    const slot = document.createElement("slot") as HTMLSlotElement;
    const slottable = document.createElement("p") as HTMLElement;
    slot.name = "content";
    slottable.slot = "content";
    shadowRoot.append(slot);
    document.body?.append(host, slottable);

    const changed = new Promise<void>((resolve) => {
      slot.addEventListener(
        "slotchange",
        () => {
          resolve();
        },
        { once: true },
      );
    });
    host.moveBefore(slottable, null);

    expect(slot.assignedNodes()).toEqual([slottable]);
    await changed;

    document.body?.moveBefore(slottable, null);
    expect(slot.assignedNodes()).toEqual([]);
  });

  it("signals fallback content moved into a slot", async () => {
    const document = parseHTML();
    const host = document.createElement("div");
    const shadowRoot = host.attachShadow({ mode: "open" });
    const slot = document.createElement("slot") as HTMLSlotElement;
    const fallback = document.createElement("p");
    shadowRoot.append(slot, fallback);

    const changed = new Promise<void>((resolve) => {
      slot.addEventListener(
        "slotchange",
        () => {
          resolve();
        },
        { once: true },
      );
    });
    slot.moveBefore(fallback, null);

    await changed;
    expect(slot.assignedNodes()).toEqual([]);
    expect(slot.firstChild).toBe(fallback);
  });
});
