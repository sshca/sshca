import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cleanPasskeyName,
  counterAdvanced,
  hasRecentAuth,
  REAUTH_WINDOW_MS,
} from "./webauthn";

test("accepts a counter that moved forward and a counterless authenticator", () => {
  assert.equal(counterAdvanced(0, 0), true);
  assert.equal(counterAdvanced(0, 1), true);
  assert.equal(counterAdvanced(4, 5), true);
});

test("rejects a counter that did not increase once one was recorded", () => {
  assert.equal(counterAdvanced(5, 5), false);
  assert.equal(counterAdvanced(5, 4), false);
  assert.equal(counterAdvanced(5, 0), false);
  assert.equal(counterAdvanced(1.5, 2), false);
  assert.equal(counterAdvanced(-1, 0), false);
});

test("treats a password or passkey login as recent for ten minutes", () => {
  assert.equal(hasRecentAuth({ authTime: Date.now() }), true);
  assert.equal(
    hasRecentAuth({ authTime: Date.now() - REAUTH_WINDOW_MS - 1 }),
    false,
  );
  assert.equal(hasRecentAuth({ authTime: Date.now() + 120_000 }), false);
  assert.equal(hasRecentAuth({}), false);
});

test("trims passkey names and rejects blank or oversized ones", () => {
  assert.equal(cleanPasskeyName("  Laptop  "), "Laptop");
  assert.equal(cleanPasskeyName("   "), null);
  assert.throws(() => cleanPasskeyName("   ", true), /required/);
  assert.throws(() => cleanPasskeyName("x".repeat(81)), /80 characters/);
});
