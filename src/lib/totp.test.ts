import test from "node:test";
import assert from "node:assert/strict";
import { totpFromUri, parseTotpUri, generateTotp, decodeBase32 } from "./totp";

// RFC 6238 Appendix B, secret = ASCII "12345678901234567890" in base32.
const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

test("matches the RFC 6238 SHA-1 test vectors", () => {
  const vectors: [number, string][] = [
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
    [20000000000, "65353130"],
  ];
  for (const [time, expected] of vectors) {
    assert.equal(generateTotp({ secret: RFC_SECRET, algorithm: "sha1", digits: 8, period: 30 }, time), expected);
  }
});

test("decodes base32 with and without padding", () => {
  assert.deepEqual(decodeBase32("MZXW6==="), Buffer.from("foo"));
  assert.deepEqual(decodeBase32("mzxw6"), Buffer.from("foo"));
  assert.deepEqual(decodeBase32("MZXW 6"), Buffer.from("foo"));
});

test("rejects a secret that is not base32", () => {
  assert.throws(() => decodeBase32("not!base32"), /Invalid base32/);
});

test("parses an otpauth URI and its defaults", () => {
  const p = parseTotpUri(`otpauth://totp/Example:me?secret=${RFC_SECRET}&issuer=Example`);
  assert.deepEqual(p, { secret: RFC_SECRET, algorithm: "sha1", digits: 6, period: 30 });
});

test("honours explicit algorithm, digits and period", () => {
  const p = parseTotpUri(`otpauth://totp/x?secret=${RFC_SECRET}&algorithm=SHA256&digits=8&period=60`);
  assert.deepEqual(p, { secret: RFC_SECRET, algorithm: "sha256", digits: 8, period: 60 });
});

test("treats a bare secret as sha1/6/30, which is what Proton stores for a typed key", () => {
  assert.deepEqual(parseTotpUri(RFC_SECRET), { secret: RFC_SECRET, algorithm: "sha1", digits: 6, period: 30 });
});

test("rejects unsupported parameters rather than silently guessing", () => {
  assert.throws(() => parseTotpUri("otpauth://totp/x?secret=AAAA&algorithm=MD5"), /Unsupported TOTP algorithm/);
  assert.throws(() => parseTotpUri("otpauth://totp/x?secret=AAAA&digits=99"), /Unsupported TOTP digit count/);
  assert.throws(() => parseTotpUri("otpauth://totp/x?secret=AAAA&period=0"), /Unsupported TOTP period/);
  assert.throws(() => parseTotpUri("otpauth://totp/x?issuer=Example"), /no secret/);
});

test("the code changes when the period rolls over and is stable within it", () => {
  const uri = `otpauth://totp/x?secret=${RFC_SECRET}`;
  // 1111111111 and 1111111120 share window 37037037; 1111111141 is the next one.
  assert.equal(totpFromUri(uri, 1111111111), totpFromUri(uri, 1111111120));
  assert.notEqual(totpFromUri(uri, 1111111111), totpFromUri(uri, 1111111141));
});
