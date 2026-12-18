const bcrypt = require("bcryptjs");
const crypto = require("crypto");

const hashPassword = (pw) => bcrypt.hash(pw, 10);
const checkPassword = (pw, hash) => (hash ? bcrypt.compare(String(pw ?? ""), hash) : Promise.resolve(false));
const sha256 = (v) => crypto.createHash("sha256").update(String(v)).digest("hex");
const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString("hex");
const tempPassword = () => crypto.randomBytes(6).toString("base64url").slice(0, 8);
const sixDigitCode = () => String(crypto.randomInt(100000, 1000000));

/** Constant-time compare for two hex digests. */
const sameHash = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/**
 * Throttle repeated failed sign-ins: after `max` failures an identifier is
 * locked for `lockMs` (SRS section 10). In memory, per server process.
 */
function makeThrottle(max, lockMs) {
  const failures = new Map();
  return {
    locked(key) {
      const f = failures.get(key);
      return Boolean(f && f.until > Date.now());
    },
    fail(key) {
      const cur = failures.get(key) ?? { count: 0, until: 0 };
      cur.count += 1;
      if (cur.count >= max) {
        cur.until = Date.now() + lockMs;
        cur.count = 0;
      }
      failures.set(key, cur);
    },
    clear(key) {
      failures.delete(key);
    },
  };
}

module.exports = { hashPassword, checkPassword, sha256, randomToken, tempPassword, sixDigitCode, sameHash, makeThrottle };
