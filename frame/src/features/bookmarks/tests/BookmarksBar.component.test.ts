import { afterEach, expect, test, vi } from "vitest";
import { render } from "vitest-browser-svelte";
import type { BookmarkCall, BookmarkResponse } from "$shared/ipc/bindings";
import BookmarksBar from "../components/BookmarksBar.svelte";

const native = vi.hoisted(() => ({
  call: vi.fn(),
  open: vi.fn(async () => ({ accepted: true, operation_id: null })),
}));
vi.mock("$domain/tabs", () => ({ tabs: { profile: () => ({ id: "profile" }) } }));
vi.mock("$shared/ipc/bindings", async () => {
  const { mockBindings } = await import("$shared/testing/bindings");
  return mockBindings({ bookmarkCall: native.call, browserOpenUrl: native.open });
});
afterEach(() => {
  vi.clearAllMocks();
});

test("opens folders and middle-clicks a stored link in a new tab", async () => {
  native.call.mockImplementation(async (owner: string, call: BookmarkCall): Promise<BookmarkResponse> => {
    expect(owner).toBe("profile");
    if (call.kind !== "list") throw new Error("unexpected write");
    const folder = call.folder;
    return {
      kind: "listing",
      folder,
      path: folder ? [{ id: folder, title: "Folder" }] : [],
      items: [{
        id: folder ? "page" : "folder",
        title: folder ? "Read me" : "Folder",
        url: folder ? "https://example.org/" : null,
        icon: null,
        children: folder ? 0 : 1,
        parent: folder,
      }],
    };
  });
  const screen = await render(BookmarksBar, { profile: "profile", manage: vi.fn() });
  await screen.getByRole("button", { name: "Folder" }).click();
  const link = screen.getByRole("button", { name: "Read me" });
  await expect.element(link).toBeVisible();
  link.element().dispatchEvent(new MouseEvent("auxclick", { bubbles: true, button: 1 }));
  await expect.poll(() => native.open.mock.calls.length).toBe(1);
  expect(native.open).toHaveBeenCalledWith("https://example.org/", true);
});
