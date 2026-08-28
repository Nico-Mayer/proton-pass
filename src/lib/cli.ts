import { environment, showToast, Toast } from "@raycast/api";
import path from "path";
import fs from "fs";
import afs from "fs/promises";
import { createHash } from "crypto";
import { createReadStream } from "fs";
import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

const CLI_VERSION = "2.3.3";

interface CliPlatformInfo {
  filename: string;
  sha256: string;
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
  return path.join(passCliDirectory(), "pass-cli");
}

export function isCliInstalled(): boolean {
  return fs.existsSync(passCliFilepath());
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
  const dir = passCliDirectory();
  const tempDir = path.join(environment.supportPath, ".tmp");

  console.log(`Downloading pass-cli from: ${binaryUrl}`);

  const downloadedFile = path.join(tempDir, "pass-cli");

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
    installToast.style = Toast.Style.Failure;
    installToast.title = "Failed to Install Proton Pass CLI";
    installToast.message = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not download pass-cli: ${error instanceof Error ? error.message : String(error)}`);
  }

  try {
    const fileHash = await new Promise<string>((resolve, reject) => {
      const hash = createHash("sha256");
      const stream = createReadStream(downloadedFile);
      stream.on("data", (data) => hash.update(data));
      stream.on("end", () => resolve(hash.digest("hex")));
      stream.on("error", reject);
    });
    console.log(`Downloaded file hash: ${fileHash}`);
    console.log(`Expected hash: ${platformInfo.sha256}`);

    if (fileHash !== platformInfo.sha256) {
      throw new Error(`SHA256 hash mismatch. Expected: ${platformInfo.sha256}, Got: ${fileHash}`);
    }

    installToast.message = "Installing binary...";
    await afs.mkdir(dir, { recursive: true });
    await afs.copyFile(downloadedFile, cli);
  } catch (error) {
    installToast.style = Toast.Style.Failure;
    installToast.title = "Failed to Install Proton Pass CLI";
    installToast.message = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not verify pass-cli: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    try {
      await afs.rm(tempDir, { recursive: true });
    } catch {
      // Ignore cleanup errors
    }
  }

  try {
    await afs.chmod(cli, "755");
  } catch (error) {
    try {
      await afs.rm(cli);
    } catch {
      // Ignore cleanup errors
    }
    installToast.style = Toast.Style.Failure;
    installToast.title = "Failed to Install Proton Pass CLI";
    installToast.message = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not set permissions on pass-cli: ${error instanceof Error ? error.message : String(error)}`);
  }

  // Remove macOS quarantine attribute — downloaded binaries are quarantined by
  // Gatekeeper and will fail to execute without this step.
  try {
    await execFileAsync("/usr/bin/xattr", ["-d", "com.apple.quarantine", cli]);
  } catch {
    // Attribute may not be present; ignore.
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
