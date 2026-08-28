// Kept free of Raycast and Node imports so it can be unit tested directly, the
// same way pass-cli-normalize.ts and login-url.ts are.

import { PassCliErrorType } from "./types";

// Each cause is identified by its OWN detail, never by a generic wrapper.
//
// This matters because `error creating client features` is what the CLI emits
// for any failure to construct its client, and at least two unrelated causes
// arrive inside it — an unreadable keyring and an undecryptable local database.
// Matching the wrapper reported both as a keyring problem and sent users to fix
// the wrong thing.
//
// No pattern here is a substring of a pattern in another bucket, so the result
// does not depend on evaluation order. A test asserts that property.
export const CLI_ERROR_PATTERNS: ReadonlyArray<{ type: PassCliErrorType; patterns: readonly string[] }> = [
  {
    type: "database_error",
    patterns: ["failed to open encrypted database", "file is not a database", "failed to initialize database"],
  },
  {
    type: "keyring_error",
    patterns: [
      "could not get local key from keyring",
      "error accessing credential on keyring",
      "cannot get the encryption key",
      "failed to get encryption key for database",
    ],
  },
  {
    type: "not_authenticated",
    patterns: [
      "requires an authenticated client",
      "not authenticated",
      "login required",
      "please login",
      "not logged in",
    ],
  },
  { type: "network_error", patterns: ["network", "timeout", "timed out", "connection", "dns"] },
];

export function classifyCliError(text: string): PassCliErrorType {
  const normalized = text.toLowerCase();
  for (const { type, patterns } of CLI_ERROR_PATTERNS) {
    if (patterns.some((pattern) => normalized.includes(pattern))) return type;
  }
  return "unknown";
}
