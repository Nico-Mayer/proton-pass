import { environment, showToast, Toast, getPreferenceValues } from "@raycast/api";
import path from "path";
import fs from "fs";
import afs from "fs/promises";
import { createHash } from "crypto";
import { createReadStream } from "fs";
import { execFile } from "child_process";
import { promisify } from "util";
import { isMacOS, isWindows } from "./platform";

const execFileAsync = promisify(execFile);

const CLI_VERSION = "2.3.3";
const DEFAULT_CLI_COMMAND = "pass-cli";

type CliPathPreferenceValues = { cliPath?: string };

// The one way to obtain a path to the CLI. Everything that executes it, hands it
// to a terminal, or installs it goes through here, so there is a single
// normalization and validation rule rather than one per caller.
//
// Returns an UNQUOTED path. Most callers pass it to execFile, which takes an
// argv array and must not be given a quoted string. Shell quoting is the job of
// the one caller that builds shell text; see shellQuoteSingle in terminal.ts.
export async function resolveCliPath(): Promise<string> {
  const configured = normalizeConfiguredCliPath(getPreferenceValues<CliPathPreferenceValues>().cliPath);
  // The provisioned path is constructed by the extension, so it needs no
  // user-input validation — only the configured value does.
  return configured ? validateCliPath(configured) : ensureCli();
}

// The bare command name is treated as "not configured": it only resolves when the
// CLI happens to be on the caller's PATH, which is exactly not the case when the
// extension provisioned the CLI itself.
function normalizeConfiguredCliPath(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  let trimmed = value.trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  if (trimmed.length === 0 || trimmed === DEFAULT_CLI_COMMAND) return undefined;
  return trimmed;
}

function validateCliPath(cliPath: string): string {
  for (let i = 0; i < cliPath.length; i++) {
    const code = cliPath.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      throw new Error("CLI path contains invalid control characters. Please check your CLI Path preference.");
    }
  }
  return cliPath;
}

interface CliPlatformInfo {
  filename: string;
  sha256: string;
  // Set when the download is an archive rather than a bare executable. Windows
  // builds ship a zip holding the executable plus a sidecar library whose name
  // changes between releases, so the archive is unpacked wholesale instead of
  // by member name.
  archive?: boolean;
}

const CLI_PLATFORMS: Record<string, CliPlatformInfo> = {
  "darwin-arm64": {
    filename: "pass-cli-macos-aarch64",
    sha256: "3281587ac9c50ae2f1604ba75e9d1d39b6debb221b65a6cc56f64d626ede3dbc",
  },
  "darwin-x64": {
    filename: "pass-cli-macos-x86_64",
    sha256: "275f6159f63d152ecdd9d4e2969ef515291619005e0d30ab762daee26081621c",
  },
  "win32-x64": {
    filename: "pass-cli-windows-x86_64.zip",
    sha256: "4169c7644e3475f294d265e2f1262476573e41d372b905187222c52f1c6dbca5",
    archive: true,
  },
};

function getPlatformKey(): string {
  const platform = process.platform;
  const arch = process.arch;
  return `${platform}-${arch}`;
}

export function passCliDirectory(): string {
  return path.join(environment.supportPath, "cli");
}

export function passCliFilepath(): string {
  return path.join(passCliDirectory(), isWindows ? "pass-cli.exe" : "pass-cli");
}

export function isCliInstalled(): boolean {
  return fs.existsSync(passCliFilepath());
}

// Windows 10 1803 and later ship bsdtar at this path, and it reads zip
// archives. Calling it directly keeps unpacking free of extra dependencies and
// clear of the PowerShell script host, whose execution policy is a common
// source of install failures.
function systemTarFilepath(): string {
  const systemRoot = process.env.SystemRoot || process.env.SYSTEMROOT || "C:\\Windows";
  return path.join(systemRoot, "System32", "tar.exe");
}

async function hashFile(filepath: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(filepath);
    stream.on("data", (data) => hash.update(data));
    stream.on("end", () => resolve(hash.digest("hex")));
    stream.on("error", reject);
  });
}

async function installDownloadedCli(downloadedFile: string, platformInfo: CliPlatformInfo): Promise<void> {
  const dir = passCliDirectory();
  await afs.mkdir(dir, { recursive: true });

  if (!platformInfo.archive) {
    await afs.copyFile(downloadedFile, passCliFilepath());
    return;
  }

  await execFileAsync(systemTarFilepath(), ["-xf", downloadedFile, "-C", dir]);

  if (!isCliInstalled()) {
    throw new Error("Archive did not contain the pass-cli executable.");
  }
}

async function applyMacOSPostInstall(cli: string): Promise<void> {
  await afs.chmod(cli, "755");

  // Remove macOS quarantine attribute — downloaded binaries are quarantined by
  // Gatekeeper and will fail to execute without this step.
  try {
    await execFileAsync("/usr/bin/xattr", ["-d", "com.apple.quarantine", cli]);
  } catch {
    // Attribute may not be present; ignore.
  }
}

function failInstall(toast: Toast, prefix: string, error: unknown): never {
  const message = error instanceof Error ? error.message : String(error);
  toast.style = Toast.Style.Failure;
  toast.title = "Failed to Install Proton Pass CLI";
  toast.message = message;
  throw new Error(`${prefix}: ${message}`);
}

export async function ensureCli(): Promise<string> {
  const cli = passCliFilepath();

  if (fs.existsSync(cli)) {
    console.log("pass-cli already installed at:", cli);
    return cli;
  }

  const installToast = await showToast({
    style: Toast.Style.Animated,
    title: "Installing Proton Pass CLI",
    message: "Downloading binary...",
  });

  const platformKey = getPlatformKey();
  const platformInfo = CLI_PLATFORMS[platformKey];

  if (!platformInfo) {
    throw new Error(
      `Unsupported platform: ${platformKey}. Supported platforms: ${Object.keys(CLI_PLATFORMS).join(", ")}`,
    );
  }

  const binaryUrl = `https://proton.me/download/pass-cli/${CLI_VERSION}/${platformInfo.filename}`;
  const tempDir = path.join(environment.supportPath, ".tmp");

  console.log(`Downloading pass-cli from: ${binaryUrl}`);

  const downloadedFile = path.join(tempDir, platformInfo.filename);

  try {
    await afs.mkdir(tempDir, { recursive: true });
    const response = await fetch(binaryUrl);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    await afs.writeFile(downloadedFile, buffer);
    installToast.message = "Download complete. Verifying binary...";
  } catch (error) {
    failInstall(installToast, "Could not download pass-cli", error);
  }

  try {
    const fileHash = await hashFile(downloadedFile);
    console.log(`Downloaded file hash: ${fileHash}`);
    console.log(`Expected hash: ${platformInfo.sha256}`);

    if (fileHash !== platformInfo.sha256) {
      throw new Error(`SHA256 hash mismatch. Expected: ${platformInfo.sha256}, Got: ${fileHash}`);
    }

    installToast.message = "Installing binary...";
    await installDownloadedCli(downloadedFile, platformInfo);
  } catch (error) {
    // Leave nothing half-installed behind: a partially extracted archive would
    // otherwise make isCliInstalled() report success.
    await clearCliCache();
    failInstall(installToast, "Could not install pass-cli", error);
  } finally {
    try {
      await afs.rm(tempDir, { recursive: true });
    } catch {
      // Ignore cleanup errors
    }
  }

  if (isMacOS) {
    try {
      await applyMacOSPostInstall(cli);
    } catch (error) {
      await clearCliCache();
      failInstall(installToast, "Could not set permissions on pass-cli", error);
    }
  }

  console.log("pass-cli installed successfully at:", cli);
  installToast.style = Toast.Style.Success;
  installToast.title = "Proton Pass CLI Ready";
  installToast.message = "Download and installation complete.";
  return cli;
}

export async function clearCliCache(): Promise<void> {
  try {
    const dir = passCliDirectory();
    await afs.rm(dir, { recursive: true });
  } catch {
    // Ignore errors if directory doesn't exist
  }
}
