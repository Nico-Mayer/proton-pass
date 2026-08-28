import { showToast, Toast, getPreferenceValues } from "@raycast/api";
import { execFile } from "child_process";
import { promisify } from "util";
import { isMacOS, isWindows } from "./platform";

const execFileAsync = promisify(execFile);

const CLI_PATH_ENV_VAR = "PASS_CLI_PATH";

// The CLI path reaches PowerShell through the environment instead of the script
// text, so no part of it is ever parsed as PowerShell and the script below stays
// constant. The launched shell keeps its window open with -NoExit so a failed
// login stays readable instead of flashing shut.
const WINDOWS_LOGIN_SCRIPT = `Start-Process -FilePath 'powershell.exe' -ArgumentList '-NoExit','-NoProfile','-Command','& $env:${CLI_PATH_ENV_VAR} login'`;

function validateCliPath(cliPath: string): string {
  if (cliPath.trim().length === 0) {
    throw new Error("CLI path cannot be empty. Please check your CLI Path preference.");
  }

  for (let i = 0; i < cliPath.length; i++) {
    const code = cliPath.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      throw new Error("CLI path contains invalid control characters. Please check your CLI Path preference.");
    }
  }
  return cliPath;
}

export function escapeAppleScriptString(str: string): string {
  return str.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function buildTerminalLoginScript(cliPath: string): string {
  const escapedCliPath = escapeAppleScriptString(cliPath);
  return `tell application "Terminal" to do script "${escapedCliPath} login"`;
}

async function openMacOSLoginTerminal(cliPath: string): Promise<void> {
  await execFileAsync("osascript", ["-e", buildTerminalLoginScript(cliPath)]);
}

async function openWindowsLoginTerminal(cliPath: string): Promise<void> {
  await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_LOGIN_SCRIPT], {
    env: { ...process.env, [CLI_PATH_ENV_VAR]: cliPath },
  });
}

export async function openTerminalForLogin(): Promise<void> {
  if (!isMacOS && !isWindows) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Unsupported Platform",
      message: "Opening a login terminal is only supported on macOS and Windows.",
    });
    return;
  }

  const preferences = getPreferenceValues<{ cliPath?: string }>();
  const rawCliPath = preferences.cliPath || "pass-cli";
  const cliPath = validateCliPath(rawCliPath);

  try {
    if (isWindows) {
      await openWindowsLoginTerminal(cliPath);
    } else {
      await openMacOSLoginTerminal(cliPath);
    }
    await showToast({
      style: Toast.Style.Success,
      title: "Terminal opened",
      message: "Please complete login in the terminal",
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    await showToast({
      style: Toast.Style.Failure,
      title: "Failed to open Terminal",
      message,
    });
  }
}
