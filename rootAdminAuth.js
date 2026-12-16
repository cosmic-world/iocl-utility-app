const crypto = require("crypto");

const ROOT_TOKEN_TTL_MS = 60 * 60 * 1000;
const PASSWORD_HASH_LENGTH = 64;

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, PASSWORD_HASH_LENGTH);

  return {
    salt: salt.toString("hex"),
    hash: hash.toString("hex"),
  };
}

function verifyPassword(password, saltHex, hashHex) {
  if (
    typeof password !== "string" ||
    !/^[a-f0-9]{32}$/i.test(String(saltHex || "")) ||
    !/^[a-f0-9]{128}$/i.test(String(hashHex || ""))
  ) {
    return false;
  }

  const salt = Buffer.from(saltHex, "hex");
  const expectedHash = Buffer.from(hashHex, "hex");
  const actualHash = crypto.scryptSync(password, salt, PASSWORD_HASH_LENGTH);

  return crypto.timingSafeEqual(actualHash, expectedHash);
}

function encodeBase64Url(value) {
  return Buffer.from(value)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function decodeBase64Url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(base64, "base64").toString("utf8");
}

function createRootToken(userId, secret, now = Date.now()) {
  if (typeof secret !== "string" || secret.length < 32) {
    throw new Error("ROOT_ADMIN_SESSION_SECRET must be at least 32 characters.");
  }

  const payload = encodeBase64Url(
    JSON.stringify({
      sub: Number(userId),
      exp: now + ROOT_TOKEN_TTL_MS,
    }),
  );
  const signature = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

  return `${payload}.${signature}`;
}

function verifyRootToken(token, secret, now = Date.now()) {
  if (
    typeof token !== "string" ||
    typeof secret !== "string" ||
    secret.length < 32
  ) {
    return null;
  }

  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) return null;

  const expectedSignature = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
  const supplied = Buffer.from(signature);
  const expected = Buffer.from(expectedSignature);
  if (
    supplied.length !== expected.length ||
    !crypto.timingSafeEqual(supplied, expected)
  ) {
    return null;
  }

  try {
    const claims = JSON.parse(decodeBase64Url(payload));
    const userId = Number(claims.sub);
    if (
      !Number.isInteger(userId) ||
      userId <= 0 ||
      !Number.isFinite(claims.exp) ||
      claims.exp <= now
    ) {
      return null;
    }

    return { userId };
  } catch {
    return null;
  }
}

function secretsMatch(suppliedValue, expectedValue) {
  if (
    typeof suppliedValue !== "string" ||
    typeof expectedValue !== "string" ||
    !expectedValue
  ) {
    return false;
  }

  const supplied = Buffer.from(suppliedValue);
  const expected = Buffer.from(expectedValue);
  return (
    supplied.length === expected.length &&
    crypto.timingSafeEqual(supplied, expected)
  );
}

module.exports = {
  ROOT_TOKEN_TTL_MS,
  createRootToken,
  hashPassword,
  secretsMatch,
  verifyPassword,
  verifyRootToken,
};
