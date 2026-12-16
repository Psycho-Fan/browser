import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { flushSync } from "svelte";
import "$styles/global.css";
import type { SidebarNodeView } from "$shared/ipc/bindings";
import { emitNativeEvent } from "$shared/testing/native-events";
import { revision, tabFixture } from "$shared/testing/fixtures";
import { preferences } from "$domain/preferences";
import { surface } from "$domain/surface";
import { tabs } from "$domain/tabs";
import * as launch from "$session/motion.svelte";
import * as sidebar from "$session/sidebar-mode.svelte";
import Shell from "../Shell.svelte";

const native = vi.hoisted(() => ({
  setEssential: vi.fn(async () => ({ accepted: true, operation_id: null })),
}));

vi.mock("$shared/ipc/bindings", async () => {
  const { mockBindings } = await import("$shared/testing/bindings");
  return mockBindings({
    bookmarkCall: async () => ({ kind: "listing", folder: null, path: [], items: [] }),
    downloadCall: async () => ({
      kind: "updates",
      entries: [],
      removed: [],
      cleanup: { running: false, error: null },
    }),
    pagePermissionCardHost: async () => {},
    tabsBootstrap: async () => {},
    sidebarSetHidden: async () => {},
    sidebarPeek: async () => {},
    sidebarSetWidth: async () => {},
    sidebarResize: async () => false,
    sidebarResizeGuide: async () => true,
    settingGet: async () => null,
    searchShortcutDefaults: async () => [],
    settingSet: async () => ({ accepted: true, operation_id: null }),
    tabsSetEssential: native.setEssential,
    tabDragOver: async () => undefined,
    tabDrop: async () => ({ accepted: true, operation_id: null }),
  });
});

vi.mock("$domain/operations", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  settle: async () => ({ outcome: "succeeded" }),
}));

afterEach(() => {
  preferences.dispose();
  sidebar.setMode("default");
  surface.dispose();
  tabs.dispose();
  native.setEssential.mockClear();
});

async function rail(horizontal = false) {
  await preferences.init();
  if (!horizontal) emitNativeEvent("uiCommand", "preference.ui.tab-layout=vertical");
  await page.viewport(900, 700);
  launch.dispose();
  await surface.init();
  await tabs.init();
  const kept = [tabFixture({ id: "k", title: "Kept", zoom: null })];
  const open = ["a", "b", "c"].map((id) => tabFixture({ id, title: `Tab ${id}` }));
  const node = (id: string, section: "favorites" | "pinned" | "today"): SidebarNodeView => ({
    id,
    parent_id: null,
    section,
    kind: { type: "tab", tab_id: id },
  });
  emitNativeEvent("itemsChanged", {
    projection_revision: revision(Date.now()),
    profile: horizontal ? { id: "p", name: "Personal", kind: "default" } : null,
    spaces: [],
    active_space_id: null,
    nodes: [
      node("k", horizontal ? "pinned" : "favorites"),
      ...open.map((tab) => node(tab.id, "today")),
    ],
    tabs: [...kept, ...open],
    active: "a",
    split_group: null,
  });
  // The rail a Mac now keeps for Work and the tools, set directly.
  sidebar.setMode("compact");
  flushSync();
  await render(Shell);
  const item = (id: string) =>
    document.querySelector<HTMLElement>(`.rail-item[aria-label="${id}"]`) ??
    document.querySelector<HTMLElement>(`[data-motion-key="tab:${id}"] button`)!;
  return { item };
}

const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));

function press(handle: HTMLElement, to: { x: number; y: number }) {
  const from = handle.getBoundingClientRect();
  const start = { x: from.left + from.width / 2, y: from.top + from.height / 2 };
  const init = { bubbles: true, pointerId: 1, button: 0, isPrimary: true };
  handle.dispatchEvent(
    new PointerEvent("pointerdown", { ...init, clientX: start.x, clientY: start.y }),
  );
  handle.dispatchEvent(
    new PointerEvent("pointermove", { ...init, clientX: start.x, clientY: start.y + 8 }),
  );
  handle.dispatchEvent(new PointerEvent("pointermove", { ...init, clientX: to.x, clientY: to.y }));
  return () =>
    handle.dispatchEvent(new PointerEvent("pointerup", { ...init, clientX: to.x, clientY: to.y }));
}

test("fresh profiles keep one full-width toolbar above the page across resizes", async () => {
  await rail(true);
  const bounds = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
  await expect.poll(() => document.querySelector(".bookmark-slot nav")).toBeTruthy();
  for (const [width, height] of [
    [1280, 720],
    [1920, 1080],
    [2560, 1440],
    [680, 720],
  ] as const) {
    await page.viewport(width, height);
    await frame();
    await frame();
    expect(document.querySelector(".browser-sidebar")).toBeNull();
    expect(bounds('[data-strip-id="k"]').width).toBeGreaterThan(0);
    const stage = bounds(".stage-column");
    expect([stage.x, stage.y, stage.width, stage.height]).toEqual([0, 0, width, height]);
    for (const [selector, y, h] of [
      [".strip", 0, 40],
      [".browser-toolbar", 40, 44],
      [".bookmark-slot", 84, 32],
    ] as const) {
      const row = bounds(selector);
      expect([row.x, row.y, row.width, row.height]).toEqual([0, y, width, h]);
    }
    const address = bounds(".browser-toolbar [data-zephium-address]");
    expect(address.top).toBeGreaterThanOrEqual(40);
    expect(address.bottom).toBeLessThanOrEqual(84);
    expect(address.width).toBeGreaterThan(width / 3);
    expect(bounds(".bookmark-slot nav").height).toBeGreaterThan(0);
    expect(bounds(".browser-toolbar .utilities-trigger").width).toBeGreaterThan(0);
    expect(
      getComputedStyle(document.querySelector(".browser-toolbar .utilities-trigger")!).opacity,
    ).toBe("1");
    if (width >= 1280) {
      const buttons = document.querySelectorAll(".browser-toolbar button");
      expect(
        [...buttons].filter((button) => button.getBoundingClientRect().width > 0).length,
      ).toBeGreaterThanOrEqual(12);
    }
  }
  flushSync(() => emitNativeEvent("uiCommand", "preference.ui.bookmark-bar=false"));
  expect(document.querySelector(".bookmark-slot")).toBeNull();
  expect(bounds(".top-rows").bottom).toBe(84);
});

test("internal navigation cannot bring back the vertical tab host", async () => {
  await rail(true);
  for (const route of ["settings", "extensions", "return"]) {
    flushSync(() => emitNativeEvent("uiCommand", "browser." + route));
    expect(document.querySelector(".shell")?.getAttribute("data-zephium-surface")).toBe(
      route === "return" ? "browse" : route,
    );
    expect(document.querySelector(".browser-sidebar")).toBeNull();
    expect(document.querySelectorAll(".browser-toolbar [data-zephium-address]")).toHaveLength(1);
    expect(document.querySelector(".strip")).toBeTruthy();
    expect(document.querySelector(".bookmark-slot")).toBeTruthy();
    const categories = document.querySelector<HTMLElement>(".settings-categories");
    if (route === "settings") {
      expect(categories?.getBoundingClientRect().width).toBeGreaterThan(0);
      expect(categories?.closest("[popover]")).toBeNull();
      const links = categories!.querySelectorAll<HTMLButtonElement>(".settings-nav-item");
      expect(links.length).toBeGreaterThan(1);
      const other = [...links].find((item) => item.getAttribute("aria-current") !== "page");
      expect(other).toBeDefined();
      flushSync(() => other!.click());
      expect(other!.getAttribute("aria-current")).toBe("page");
      expect(categories!.isConnected).toBe(true);
    } else {
      expect(categories).toBeNull();
    }
  }
});

test("the rail's tabs reorder in place", async () => {
  const { item } = await rail();
  const target = item("c").getBoundingClientRect();
  const release = press(item("a"), {
    x: target.left + target.width / 2,
    y: target.bottom - 4,
  });
  await frame();
  release();
  await expect.poll(() => native.setEssential.mock.calls.length).toBe(1);
  expect(native.setEssential).toHaveBeenCalledWith("a", false, null);
});

test("a rail tab dropped on the kept sites is kept", async () => {
  const { item } = await rail();
  const kept = item("k").getBoundingClientRect();
  const release = press(item("b"), { x: kept.left + kept.width / 2, y: kept.top + 6 });
  await frame();
  release();
  await expect.poll(() => native.setEssential.mock.calls.length).toBe(1);
  expect(native.setEssential).toHaveBeenCalledWith("b", true, "k");
});

test("changing layout transfers each tab sentinel synchronously without duplicating kept sites", async () => {
  await rail();
  const assertRows = (horizontal: boolean) => {
    expect(document.querySelectorAll(".browser-sidebar")).toHaveLength(horizontal ? 0 : 1);
    expect(document.querySelectorAll("[data-zephium-address]")).toHaveLength(1);
    const input = document.querySelector<HTMLInputElement>(".browser-toolbar input")!;
    expect(input.value).toBe("https://example.com/");
    expect(input.getBoundingClientRect().width).toBeGreaterThan(100);
    for (const id of ["a", "b", "c", "k"]) {
      const rows = document.querySelectorAll(`[data-zephium-tab-id="${id}"]`);
      expect(rows).toHaveLength(1);
      const row = rows[0]!;
      const tab = tabs.tabs().find((item) => item.id === id)!;
      expect(row.querySelector("[data-zephium-tab-label]")?.textContent).toBe(tab.title);
      expect(row.getAttribute("data-zephium-tab-url")).toBe(tab.url ?? "");
      expect(row.getAttribute("data-zephium-projection-revision")).toBe(tab.projection_revision);
      expect(row.hasAttribute("data-strip-id")).toBe(horizontal);
    }
  };
  assertRows(false);
  flushSync(() => emitNativeEvent("uiCommand", "preference.ui.tab-layout=horizontal"));
  assertRows(true);
  const dormant = document.querySelector<HTMLElement>('[data-strip-id="k"]')!;
  expect(dormant.getBoundingClientRect().width).toBe(0);
  const first = document.querySelector<HTMLButtonElement>('[data-strip-id="a"] .select')!;
  const last = document.querySelector<HTMLButtonElement>('[data-strip-id="c"] .select')!;
  first.focus();
  first.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
  expect(document.activeElement).toBe(last);
  expect(tabs.activeId()).toBe("a");
  flushSync(() => emitNativeEvent("uiCommand", "preference.ui.tab-layout=vertical"));
  assertRows(false);
});
