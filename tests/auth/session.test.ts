import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { hashPassword, verifyPassword, acceptablePassword } from "../../src/lib/auth/password";
import { issueSession, verifySession, sessionMatchesAccount, parseSessionSecret, SESSION_SECONDS } from "../../src/lib/auth/session-token";
import { normalizeEmail } from "../../src/lib/auth/service";
import { roleHome } from "../../src/lib/auth/roles";
import { beginLogin } from "../../src/lib/auth/throttle";

test("passwords use a randomly salted strong versioned hash", async () => {
  const password = "Testing-only-password-41";
  const first = await hashPassword(password);
  const second = await hashPassword(password);
  assert.notEqual(first, second);
  assert.ok(!first.includes(password));
  assert.equal(await verifyPassword(password, first), true);
  assert.equal(await verifyPassword("incorrect password", first), false);
  assert.equal(await verifyPassword(password, "invalid-legacy-format"), false);
  assert.equal(acceptablePassword("short"), false);
  assert.equal(acceptablePassword("student@123"), false);
  assert.equal(acceptablePassword("admin@123"), false);
  assert.equal(acceptablePassword("lecture@123"), false);
  await assert.rejects(hashPassword("too short"));
});

test("session rejects tampering, expiry, wrong secret and changed account", () => {
  const key = randomBytes(32);
  const account = { id: "account-test", role: "LECTURER", passwordHash: "test-hash", updatedAt: new Date("2026-01-01") };
  const token = issueSession(account, key, 10000);
  const decoded = verifySession(token, key, 10001);
  assert.ok(decoded);
  assert.equal(decoded.sub, account.id);
  assert.equal(sessionMatchesAccount(decoded, account, key), true);
  assert.equal(sessionMatchesAccount(decoded, { ...account, passwordHash: "new-hash" }, key), false);
  assert.equal(sessionMatchesAccount(decoded, { ...account, role: "ADMIN" }, key), false);
  assert.equal(sessionMatchesAccount(decoded, { ...account, updatedAt: new Date("2026-01-02") }, key), false);
  assert.equal(verifySession(token + "x", key, 10001), null);
  assert.equal(verifySession(token, randomBytes(32), 10001), null);
  assert.equal(verifySession(token, key, 9999), null);
  assert.equal(verifySession(token, key, 10000 + SESSION_SECONDS), null);
  assert.equal(verifySession("malformed", key, 10001), null);
  assert.throws(() => parseSessionSecret(undefined));
  assert.throws(() => parseSessionSecret("weak"));
  assert.deepEqual(parseSessionSecret(key.toString("hex")), key);
});

test("email and role routing use the authenticated account, not a user-selected role", () => {
  assert.equal(normalizeEmail("  Lecturer@EXAMPLE.EDU  "), "lecturer@example.edu");
  assert.equal(normalizeEmail("not-an-email"), null);
  assert.equal(roleHome("LECTURER"), "/lecturer/marks/overview");
  assert.equal(roleHome("ADMIN"), "/admin");
  assert.equal(roleHome("STUDENT"), "/student");
});

test("local login throttle bounds failure attempts and releases capacity", () => {
  const key = "unit-limiter@example.invalid";
  for (let index = 0; index < 5; index++) {
    const done = beginLogin(key);
    assert.ok(done);
    done(false);
  }
  assert.equal(beginLogin(key), null);
  const first = beginLogin("concurrent-a@example.invalid");
  const second = beginLogin("concurrent-b@example.invalid");
  assert.ok(first && second);
  assert.equal(beginLogin("concurrent-c@example.invalid"), null);
  first(true); second(false);
  const third = beginLogin("concurrent-c@example.invalid");
  assert.ok(third);
  third(true);
});
