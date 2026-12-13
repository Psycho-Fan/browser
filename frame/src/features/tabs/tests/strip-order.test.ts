import { expect, test } from "vitest";
import { stripInsertion } from "../lib/strip-order";

test("strip moves use native before IDs and preserve the projected array", () => {
  const order = Object.freeze(["a", "b", "c", "d"]);
  expect(stripInsertion(order, "a", "c", true)).toBe("d");
  expect(stripInsertion(order, "c", "a", false)).toBe("a");
  expect(stripInsertion(order, "a", "d", true)).toBeNull();
  expect(stripInsertion(order, "d", "b", true)).toBe("c");
});

test("ignore no-ops, missing rows and ambiguous projections", () => {
  const order = ["a", "b"];
  expect(stripInsertion(order, "a", "b", false)).toBeUndefined();
  expect(stripInsertion(order, "b", "a", true)).toBeUndefined();
  expect(stripInsertion(order, "a", "a", true)).toBeUndefined();
  expect(stripInsertion(order, "gone", "b", true)).toBeUndefined();
  expect(stripInsertion(order, "a", "gone", true)).toBeUndefined();
  expect(stripInsertion(["a", "a", "b"], "a", "b", true)).toBeUndefined();
});
