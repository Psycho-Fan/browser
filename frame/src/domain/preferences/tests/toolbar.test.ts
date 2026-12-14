import { expect, test } from "vitest";
import { moveAction, toolbarOrder } from "../toolbar";

test("the toolbar projects unique supported actions and preserves hidden buttons", () => {
  const order = toolbarOrder("media,media,bogus,downloads");
  expect(order).toEqual(["media", "downloads"]);
  expect(moveAction(order, "downloads", -1)).toEqual(["downloads", "media"]);
  expect(order).toEqual(["media", "downloads"]);
  expect(moveAction(order, "media", -1)).toBe(order);
  expect(moveAction(order, "account", 1)).toBe(order);
  expect(toolbarOrder("none")).toEqual([]);
});
