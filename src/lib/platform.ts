// Single source of truth for platform branching. Every platform-conditional code
// path in the extension derives from these values rather than sniffing for
// capabilities, so behaviour stays predictable across macOS and Windows.

export const isMacOS = process.platform === "darwin";

export const isWindows = process.platform === "win32";
