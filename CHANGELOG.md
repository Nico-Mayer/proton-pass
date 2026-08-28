# proton-pass Changelog

## [Improvements] - {PR_MERGE_DATE}

- Add an optional Log Out command that ends your session and resets the CLI's local data; off by default, enable it in the extension's settings
- Fix: a login now opens your browser and shows the authentication link instead of waiting silently
- Fix: an unreadable local CLI database now says so and tells you to reset local state, instead of blaming secure key storage
- Fix: vault roles, item counts, TOTP codes, usernames, and URLs are restored on Proton Pass CLI 2.3.3
- TOTP codes now refresh instantly instead of re-running the CLI once per item every 30 seconds
- Data commands are noticeably faster: fewer and no longer serialized CLI calls
- Add Windows support: the CLI is downloaded, verified, and unpacked automatically, and login opens a native terminal
- Keyboard shortcuts now use native modifier keys on each platform
- Update to Raycast API 2.x and Proton Pass CLI 2.3.3
- Add optional background refresh preference to control cache refresh behavior
- Add optional web integration to preselect items matching the active browser tab URL
- Clarify project documentation as independent `proton-pass` implementation

## [Improvements] - 2026-02-23

- Fix: Remove macOS quarantine attribute from auto-downloaded CLI binary so it executes correctly on first use
- View Details is now the default action (Enter) when selecting an item
- All copy actions (username, email, note, URL, custom fields) now show an in-app toast instead of closing Raycast

## [Initial Release] - 2026-02-23

- Search all items across vaults
- List and browse vaults
- Copy passwords, usernames, emails, and TOTP codes
- Generate random passwords and passphrases
- View item details with custom fields
- Transient clipboard support for sensitive data
