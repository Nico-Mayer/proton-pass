import test from "node:test";
import assert from "node:assert/strict";
import { classifyCliError, CLI_ERROR_PATTERNS } from "./cli-errors";

// Both captured verbatim from pass-cli 2.3.3. They share the same generic
// wrapper — `Error creating client features` — which is exactly why matching on
// that wrapper reported both as a keyring problem.
const REAL_KEYRING_FAILURE = `Error: Error creating client features

Caused by:
    0: Failed to get encryption key for database
    1: Could not get local key from keyring
    2: Error accessing credential on keyring: PlatformFailure(Error { code: -25307, message: "A default keychain could not be found." })`;

const REAL_DATABASE_FAILURE = `Error: Error creating client features

Caused by:
    0: Failed to initialize database
    1: Failed to get database connection
    2: Error occurred while creating a new object: Failed to open encrypted database: file is not a database. The encryption key may not match or the database may be corrupted. Try running 'pass-cli logout --force' to reset local state.
    3: Failed to open encrypted database: file is not a database. The encryption key may not match or the database may be corrupted.
    4: Error code 0: not an error`;

test("classifies the real keyring failure as keyring_error", () => {
  assert.equal(classifyCliError(REAL_KEYRING_FAILURE), "keyring_error");
});

test("classifies the real database failure as database_error, not keyring_error", () => {
  assert.equal(classifyCliError(REAL_DATABASE_FAILURE), "database_error");
});

test("the shared generic wrapper alone does not classify", () => {
  // It is not a pattern in any bucket, so a client-construction failure whose
  // cause we have not been taught is reported honestly as unknown.
  assert.equal(classifyCliError("Error: Error creating client features"), "unknown");
});

test("classifies an unauthenticated session despite ANSI, log level and timestamp decoration", () => {
  const decorated =
    "[2m2026-08-28T18:49:55Z[0m [31mERROR[0m [2mpass-cli/src/main.rs[0m:332: " +
    "Command is not logout there is no session\nError: This operation requires an authenticated client";
  assert.equal(classifyCliError(decorated), "not_authenticated");
});

test("reports an unmatched failure as unknown rather than guessing", () => {
  assert.equal(classifyCliError("Error: something entirely new"), "unknown");
  assert.equal(classifyCliError(""), "unknown");
});

test("classification does not depend on evaluation order", () => {
  // The guarantee: no pattern in one bucket is a substring of a pattern in
  // another. If that holds, at most one bucket can match any given substring,
  // so reordering the table cannot change a result. A future pattern that
  // violates it reintroduces exactly the keyring/database collision this
  // change removed.
  const collisions: string[] = [];
  for (const a of CLI_ERROR_PATTERNS) {
    for (const b of CLI_ERROR_PATTERNS) {
      if (a.type === b.type) continue;
      for (const pa of a.patterns) {
        for (const pb of b.patterns) {
          if (pa.includes(pb) || pb.includes(pa)) collisions.push(`${a.type}:"${pa}" vs ${b.type}:"${pb}"`);
        }
      }
    }
  }
  assert.deepEqual(collisions, []);
});

test("every pattern is lowercase, since matching lowercases its input", () => {
  for (const { type, patterns } of CLI_ERROR_PATTERNS) {
    for (const pattern of patterns) {
      assert.equal(pattern, pattern.toLowerCase(), `${type} pattern "${pattern}" would never match`);
    }
  }
});
