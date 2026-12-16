const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createRootToken,
  hashPassword,
  secretsMatch,
  verifyPassword,
  verifyRootToken,
} = require("./rootAdminAuth");

const SESSION_SECRET = "test-only-root-session-secret-with-more-than-32-characters";

test("hashes root passwords and rejects incorrect passwords", () => {
  const credentials = hashPassword("test-root-password-with-14-chars");

  assert.equal(
    verifyPassword(
      "test-root-password-with-14-chars",
      credentials.salt,
      credentials.hash,
    ),
    true,
  );
  assert.equal(
    verifyPassword("incorrect-password", credentials.salt, credentials.hash),
    false,
  );
});

test("verifies signed root sessions and rejects tampering or expiry", () => {
  const now = 1_800_000_000_000;
  const token = createRootToken(42, SESSION_SECRET, now);

  assert.deepEqual(verifyRootToken(token, SESSION_SECRET, now + 1000), {
    userId: 42,
  });
  assert.equal(verifyRootToken(`${token}.tampered`, SESSION_SECRET, now + 1000), null);
  assert.equal(
    verifyRootToken(token, SESSION_SECRET, now + 60 * 60 * 1000),
    null,
  );
});

test("compares setup keys without accepting empty or mismatched values", () => {
  assert.equal(secretsMatch("setup-key", "setup-key"), true);
  assert.equal(secretsMatch("wrong-key", "setup-key"), false);
  assert.equal(secretsMatch("", ""), false);
});
