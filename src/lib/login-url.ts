// No Raycast or Node imports, so this is unit testable directly.

export const LOGIN_URL_ORIGIN = "https://account.proton.me";

// Security boundary, not a parsing convenience: the result is handed to open(),
// so only Proton's account origin is accepted.
//
// Matches accumulated output, since a stream can split a URL across chunks, and
// requires trailing whitespace — a URL truncated at a chunk boundary is itself a
// valid URL on the right origin, and would open a broken link.
export function findAuthUrl(accumulated: string): string | undefined {
  const candidates = accumulated.match(/https?:\/\/[^\s"'<>]+(?=\s)/g);
  if (!candidates) return undefined;

  for (const candidate of candidates) {
    try {
      if (new URL(candidate).origin === LOGIN_URL_ORIGIN) return candidate;
    } catch {
      // Not a URL; a later candidate may still match.
    }
  }
  return undefined;
}
