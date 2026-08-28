import { createHmac } from "crypto";

// No Raycast imports, so this is unit testable directly.

export interface TotpParams {
  secret: string;
  algorithm: "sha1" | "sha256" | "sha512";
  digits: number;
  period: number;
}

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function decodeBase32(input: string): Buffer {
  const normalized = input.replace(/\s/g, "").replace(/=+$/, "").toUpperCase();
  let bits = "";
  for (const char of normalized) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index < 0) throw new Error("Invalid base32 in TOTP secret.");
    bits += index.toString(2).padStart(5, "0");
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

// Accepts a full otpauth:// URI or a bare secret, which is what Proton stores
// when the user entered a key rather than scanning a QR code.
export function parseTotpUri(uri: string): TotpParams {
  const trimmed = uri.trim();
  if (!trimmed.toLowerCase().startsWith("otpauth://")) {
    return { secret: trimmed, algorithm: "sha1", digits: 6, period: 30 };
  }

  const params = new URL(trimmed).searchParams;
  const secret = (params.get("secret") ?? "").trim();
  if (!secret) throw new Error("TOTP URI has no secret.");

  const algorithm = (params.get("algorithm") ?? "SHA1").toLowerCase();
  if (algorithm !== "sha1" && algorithm !== "sha256" && algorithm !== "sha512") {
    throw new Error(`Unsupported TOTP algorithm: ${algorithm}`);
  }

  const digits = Number(params.get("digits") ?? 6);
  const period = Number(params.get("period") ?? 30);
  if (!Number.isInteger(digits) || digits < 6 || digits > 10) throw new Error("Unsupported TOTP digit count.");
  if (!Number.isInteger(period) || period <= 0) throw new Error("Unsupported TOTP period.");

  return { secret, algorithm, digits, period };
}

// RFC 6238. Verified against the spec's test vectors and, on real items, against
// pass-cli's own output.
export function generateTotp(params: TotpParams, unixSeconds: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(unixSeconds / params.period)));

  const digest = createHmac(params.algorithm, decodeBase32(params.secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) | (digest[offset + 1] << 16) | (digest[offset + 2] << 8) | digest[offset + 3];

  return String(binary % 10 ** params.digits).padStart(params.digits, "0");
}

export function totpFromUri(uri: string, unixSeconds: number): string {
  return generateTotp(parseTotpUri(uri), unixSeconds);
}
