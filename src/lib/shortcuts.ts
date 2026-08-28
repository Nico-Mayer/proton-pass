import { Keyboard } from "@raycast/api";

// macOS modifiers and their Windows equivalents. Modifiers that mean the same
// thing on both platforms, such as shift, are left alone.
const WINDOWS_EQUIVALENT: Partial<Record<Keyboard.KeyModifier, Keyboard.KeyModifier>> = {
  cmd: "ctrl",
  opt: "alt",
};

// Builds a shortcut that renders with native modifier keys on every supported
// platform, so call sites declare the macOS form once.
export function platformShortcut(modifiers: Keyboard.KeyModifier[], key: Keyboard.KeyEquivalent): Keyboard.Shortcut {
  return {
    macOS: { modifiers, key },
    Windows: {
      modifiers: modifiers.map((modifier) => WINDOWS_EQUIVALENT[modifier] ?? modifier),
      key,
    },
  };
}
