import { beforeEach, expect, test, vi } from "vitest";
import type { WebExtensionView } from "$shared/ipc/bindings";

const native = vi.hoisted(() => ({
  list: vi.fn(),
  accessListen: vi.fn(),
}));

vi.mock("$shared/ipc/bindings", async () => {
  const { mockBindings } = await import("$shared/testing/bindings");
  return mockBindings({ webExtensionList: native.list });
});

vi.mock("$shared/ipc/native-events", () => ({
  events: { webExtensionAccessRequested: { listen: native.accessListen } },
}));

function extension(id: string): WebExtensionView {
  return {
    profile_id: "profile",
    install_id: `install-${id}`,
    id,
    name: id,
    version: "1.0",
    description: "",
    enabled: true,
    icon: null,
    state: "running",
    error: null,
    warnings: [],
    limitations: [],
    access: "all",
    sites: [],
    site_scoped: false,
    has_options: false,
    held_update: null,
    sideloaded: false,
    pinned: false,
  };
}

type Listed = { status: "ok"; data: WebExtensionView[] };

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
});

test("a slower older list read cannot replace a newer one", async () => {
  const webext = await import("../webext.svelte");
  let settleOlder!: (value: Listed) => void;
  let settleNewer!: (value: Listed) => void;
  native.list.mockReturnValueOnce(new Promise((resolve) => (settleOlder = resolve)));
  native.list.mockReturnValueOnce(new Promise((resolve) => (settleNewer = resolve)));

  const older = webext.refresh();
  const newer = webext.refresh();
  settleNewer({ status: "ok", data: [extension("newer")] });
  await newer;
  expect(webext.list().map((entry) => entry.id)).toEqual(["newer"]);

  settleOlder({ status: "ok", data: [extension("older")] });
  await older;
  expect(webext.list().map((entry) => entry.id)).toEqual(["newer"]);
});

test("starting extensions back off and stop until someone asks again", async () => {
  vi.useFakeTimers();
  try {
    const webext = await import("../webext.svelte");
    native.list.mockResolvedValue({
      status: "ok",
      data: [{ ...extension("slow"), state: "starting" }],
    });
    await webext.refresh();
    await vi.advanceTimersByTimeAsync(600);
    expect(native.list).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(600);
    expect(native.list).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(180_000);
    expect(native.list).toHaveBeenCalledTimes(13);
    expect(webext.needsRefresh()).toBe(true);
    native.list.mockResolvedValueOnce({ status: "ok", data: [extension("slow")] });
    await webext.refresh();
    expect(webext.needsRefresh()).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

test("profile changes invalidate outstanding reads and failed refreshes can recover", async () => {
  const webext = await import("../webext.svelte");
  let finish!: (value: Listed) => void;
  native.list.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  const stale = webext.refresh();
  webext.resetRegistry();
  finish({ status: "ok", data: [extension("old")] });
  await stale;
  expect(webext.list()).toEqual([]);
  native.list.mockRejectedValueOnce(new Error("offline"));
  await webext.refresh();
  expect(webext.needsRefresh()).toBe(true);
  native.list.mockResolvedValueOnce({ status: "ok", data: [extension("new")] });
  await webext.refresh();
  expect(webext.list().map((entry) => entry.id)).toEqual(["new"]);
  expect(webext.needsRefresh()).toBe(false);
});
