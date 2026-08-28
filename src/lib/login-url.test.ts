import test from "node:test";
import assert from "node:assert/strict";
import { findAuthUrl } from "./login-url";

const REAL_ANNOUNCEMENT = `
Please open the following URL in your browser to complete authentication:

https://account.proton.me/desktop/login?app=pass#payload=0%3AB8J6WR7H%3AXvtYWhlO%2B0X8TNLMcT4%2Fu4fldstm3S6kAa2e7JBbXXc%3D%3Acli-pass

Waiting for authentication to complete...
`;

test("recognizes the authentication URL from real 2.3.3 output", () => {
  const url = findAuthUrl(REAL_ANNOUNCEMENT);
  assert.equal(
    url,
    "https://account.proton.me/desktop/login?app=pass#payload=0%3AB8J6WR7H%3AXvtYWhlO%2B0X8TNLMcT4%2Fu4fldstm3S6kAa2e7JBbXXc%3D%3Acli-pass",
  );
});

test("recognizes a URL split across two stream chunks once accumulated", () => {
  const chunkOne = "Please open:\n\nhttps://account.proton.me/desktop/log";
  const chunkTwo = "in?app=pass#payload=abc\n\nWaiting...\n";

  assert.equal(findAuthUrl(chunkOne + chunkTwo), "https://account.proton.me/desktop/login?app=pass#payload=abc");
});

test("does not emit a URL truncated at a chunk boundary", () => {
  // The truncated prefix is itself a valid URL on the right origin, so without a
  // completeness check this would be handed to open() and the login would fail.
  const truncated = "Please open:\n\nhttps://account.proton.me/desktop/log";
  assert.equal(findAuthUrl(truncated), undefined);
});

test("ignores a URL whose origin is not the proton account host", () => {
  assert.equal(findAuthUrl("See https://proton.me/support/pass-cli for help"), undefined);
  assert.equal(findAuthUrl("Visit https://evil.example.com/account.proton.me now"), undefined);
  assert.equal(findAuthUrl("Redirect: https://account.proton.me.evil.example.com/x"), undefined);
});

test("ignores a lookalike host that merely contains the origin as a prefix", () => {
  assert.equal(findAuthUrl("https://account.proton.me.attacker.test/desktop/login"), undefined);
});

test("returns undefined when the output contains no URL at all", () => {
  assert.equal(findAuthUrl(""), undefined);
  assert.equal(findAuthUrl("Waiting for authentication to complete...\n"), undefined);
});

test("picks the proton account URL even when another URL is printed first", () => {
  const output = "Docs: https://proton.me/support\nOpen: https://account.proton.me/desktop/login?app=pass\n";
  assert.equal(findAuthUrl(output), "https://account.proton.me/desktop/login?app=pass");
});

test("ignores a plain http URL on the account host", () => {
  assert.equal(findAuthUrl("http://account.proton.me/desktop/login"), undefined);
});
