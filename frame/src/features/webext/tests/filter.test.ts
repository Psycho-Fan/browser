import { expect, test } from "vitest";
import { extensionSearch, matchesExtensionState } from "../lib/filter";

test("extension search matches all words across names, descriptions and ids", () => {
  expect(extensionSearch("  DARK   AbC ")("Dark Reader", "abcde")).toBe(true);
  expect(extensionSearch("dark writer")("Dark Reader", "abcde")).toBe(false);
  expect(extensionSearch(".*")("Dark Reader")).toBe(false);
  expect(extensionSearch("")("Dark Reader")).toBe(true);
});

test("extension attention filter includes held updates and failed installations", () => {
  const ok = { state: "running" as const, enabled: true, held_update: null };
  expect(matchesExtensionState(ok, "attention")).toBe(false);
  expect(matchesExtensionState({ ...ok, state: "failed" }, "attention")).toBe(true);
  expect(matchesExtensionState({ ...ok, held_update: "2.0" }, "attention")).toBe(true);
  expect(matchesExtensionState(ok, "disabled")).toBe(false);
  expect(matchesExtensionState({ ...ok, enabled: false }, "disabled")).toBe(true);
  expect(matchesExtensionState(ok, "unknown")).toBe(false);
});
