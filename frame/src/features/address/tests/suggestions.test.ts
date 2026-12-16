import { expect, test } from "vitest";
import { addressMatches } from "../lib/suggestions";

test("local results keep bookmarks first, bound the list and reject unsafe locations", () => {
  const row = { id: "1", title: "Saved", children: 0, icon: null, parent: null };
  const saved = [null, "https://example.com", "javascript:void(0)", "http://a:b@host/", "bad"];
  const visits = Array.from({ length: 10 }, (_, index) => ({
    ...row,
    title: "Visited",
    url: index === 0 ? "https://example.com/" : "https://example.com/" + index,
    visited_at: "1",
  }));
  const items = addressMatches(
    saved.map((url) => ({ ...row, url })),
    visits,
  );
  expect(items).toHaveLength(6);
  expect(items[0]).toEqual({ title: "Saved", url: "https://example.com/" });
  expect(items[1]?.url).toBe("https://example.com/1");
  expect(items[5]?.url).toBe("https://example.com/5");
});
