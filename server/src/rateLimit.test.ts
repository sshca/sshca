import assert from "node:assert/strict";
import { test } from "node:test";
import { assertRateLimit } from "./rateLimit";

test("allows requests under the limit and rejects the next one", () => {
  const key = `burst-${Date.now()}-${Math.random()}`;
  assertRateLimit(key, 2, 60_000);
  assertRateLimit(key, 2, 60_000);
  assert.throws(() => assertRateLimit(key, 2, 60_000), /Too many requests/);
});

test("forgets hits outside the window", async () => {
  const key = `window-${Date.now()}-${Math.random()}`;
  assertRateLimit(key, 1, 30);
  assert.throws(() => assertRateLimit(key, 1, 30), /Too many requests/);
  await new Promise((resolve) => setTimeout(resolve, 40));
  assertRateLimit(key, 1, 30);
});
