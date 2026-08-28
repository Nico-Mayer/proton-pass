// No Raycast or Node imports, so this is unit testable directly.

import { PassCliErrorType } from "./types";

// Each cause is matched on its own detail, never on a generic wrapper:
// `error creating client features` covers both an unreadable keyring and an
// undecryptable database, and matching it reported both as a keyring problem.
//
// No pattern is a substring of one in another bucket, so order does not matter.
// A test asserts that.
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
