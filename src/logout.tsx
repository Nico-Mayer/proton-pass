import { List, ActionPanel, Action, Icon, showToast, Toast, confirmAlert, Alert } from "@raycast/api";
import { useState } from "react";
import { logout } from "./lib/pass-cli";
import { clearCache } from "./lib/cache";
import { PROTON_PASS_CLI_DOCS } from "./lib/types";
import { platformShortcut } from "./lib/shortcuts";

type LogoutState = "idle" | "working" | "done";

export default function Command() {
  const [state, setState] = useState<LogoutState>("idle");

  async function handleLogout() {
    // Asked every time: the operation has no undo.
    const confirmed = await confirmAlert({
      title: "Log Out of Proton Pass?",
      message:
        "This ends your Proton Pass session and resets the CLI's local data, including its encrypted database. You will need to log in again.",
      icon: Icon.Logout,
      primaryAction: { title: "Log Out", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;

    setState("working");
    const toast = await showToast({ style: Toast.Style.Animated, title: "Logging out" });

    try {
      await logout();
    } catch (error) {
      // The session may still be live, so report the failure rather than success.
      toast.style = Toast.Style.Failure;
      toast.title = "Logout failed";
      toast.message = error instanceof Error ? error.message : String(error);
      setState("idle");
      return;
    }

    try {
      // Part of the logout: cached items must not outlive the session.
      await clearCache();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Logged out, but cached data remains";
      toast.message = error instanceof Error ? error.message : String(error);
      setState("done");
      return;
    }

    toast.style = Toast.Style.Success;
    toast.title = "Logged out";
    toast.message = "Session ended and local data reset";
    setState("done");
  }

  if (state === "done") {
    return (
      <List>
        <List.EmptyView
          icon={Icon.CheckCircle}
          title="Logged Out"
          description="Your Proton Pass session has ended and the CLI's local data was reset. Use the Login command to sign in again."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="View CLI Documentation" url={PROTON_PASS_CLI_DOCS} icon={Icon.Globe} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List isLoading={state === "working"}>
      <List.EmptyView
        icon={Icon.Logout}
        title="Log Out of Proton Pass"
        description="Ends your session and resets the Proton Pass CLI's local data, including its encrypted database. Use this to sign out, or to recover when the CLI reports that its local database cannot be opened."
        actions={
          <ActionPanel>
            <Action
              title="Log out"
              icon={Icon.Logout}
              style={Action.Style.Destructive}
              onAction={handleLogout}
              shortcut={platformShortcut(["cmd"], "l")}
            />
            <Action.OpenInBrowser title="View CLI Documentation" url={PROTON_PASS_CLI_DOCS} icon={Icon.Globe} />
          </ActionPanel>
        }
      />
    </List>
  );
}
