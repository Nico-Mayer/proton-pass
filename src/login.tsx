import { List, Detail, ActionPanel, Action, Icon, showToast, Toast, open, Clipboard } from "@raycast/api";
import { useState, useEffect, useRef } from "react";
import { checkAuth, startBrowserLogin, BrowserLoginHandle } from "./lib/pass-cli";
import { PassCliError, PassCliErrorType, PROTON_PASS_CLI_DOCS } from "./lib/types";
import { openTerminalForLogin } from "./lib/terminal";
import { platformShortcut } from "./lib/shortcuts";

type AuthState = "loading" | "not-installed" | "not-authenticated" | "awaiting-browser" | "authenticated";

// One message per terminal state, so none surfaces as an unclassified failure.
const LOGIN_FAILURE_TITLES: Partial<Record<PassCliErrorType, string>> = {
  login_cancelled: "Login cancelled",
  login_expired: "Login timed out",
  not_installed: "Proton Pass CLI not found",
};

export default function Command() {
  const [authState, setAuthState] = useState<AuthState>("loading");
  // Secret: never logged, cached, or put in an error message.
  const [loginUrl, setLoginUrl] = useState<string | undefined>(undefined);
  const loginRef = useRef<BrowserLoginHandle | null>(null);

  useEffect(() => {
    async function verifyAuth() {
      try {
        setAuthState((await checkAuth()) ? "authenticated" : "not-authenticated");
      } catch (error) {
        if (error instanceof PassCliError && error.type === "not_installed") {
          setAuthState("not-installed");
          return;
        }
        if (error instanceof PassCliError && error.type === "not_authenticated") {
          setAuthState("not-authenticated");
          return;
        }
        await showToast({
          style: Toast.Style.Failure,
          title: "Error checking authentication status",
          message: error instanceof Error ? error.message : String(error),
        });
        setAuthState("not-authenticated");
      }
    }

    verifyAuth();
  }, []);

  // Not optional: without it a closed window orphans the pass-cli process.
  useEffect(() => {
    return () => loginRef.current?.cancel();
  }, []);

  async function handleBrowserLogin() {
    setLoginUrl(undefined);
    setAuthState("awaiting-browser");

    let handle: BrowserLoginHandle;
    try {
      handle = await startBrowserLogin();
    } catch (error) {
      await reportLoginFailure(error);
      return;
    }
    loginRef.current = handle;

    handle.onUrl(async (url) => {
      setLoginUrl(url);
      try {
        await open(url);
      } catch {
        // A failed launch is not a failed login: the URL is still on screen.
        await showToast({
          style: Toast.Style.Failure,
          title: "Could not open your browser",
          message: "Open or copy the URL shown to continue.",
        });
      }
    });

    try {
      await handle.completed;
      // A clean exit is not proof of a session, so confirm before reporting one.
      if (!(await checkAuth())) {
        throw new PassCliError("Login did not complete. Please try again.", "not_authenticated");
      }
      setAuthState("authenticated");
      setLoginUrl(undefined);
      await showToast({ style: Toast.Style.Success, title: "Logged in", message: "Proton Pass session is active" });
    } catch (error) {
      await reportLoginFailure(error);
    } finally {
      loginRef.current = null;
    }
  }

  async function reportLoginFailure(error: unknown) {
    const type = error instanceof PassCliError ? error.type : undefined;
    await showToast({
      style: Toast.Style.Failure,
      title: (type && LOGIN_FAILURE_TITLES[type]) ?? "Login failed",
      message: error instanceof Error ? error.message : String(error),
    });
    setLoginUrl(undefined);
    setAuthState("not-authenticated");
  }

  if (authState === "loading") {
    return <List isLoading={true} />;
  }

  if (authState === "awaiting-browser") {
    // Entered before any URL is known, so it must render without one.
    const markdown = loginUrl
      ? `# Waiting for Authentication\n\nComplete the login in your browser. If it did not open, use the link below.\n\n${loginUrl}`
      : `# Starting Login\n\nWaiting for Proton Pass to provide an authentication link.\n\nIf no link appears, use the terminal login fallback instead.`;

    return (
      <Detail
        markdown={markdown}
        actions={
          <ActionPanel>
            {loginUrl && <Action.OpenInBrowser title="Open Login URL" url={loginUrl} icon={Icon.Globe} />}
            {loginUrl && (
              <Action
                title="Copy Login URL"
                icon={Icon.Clipboard}
                onAction={() => Clipboard.copy(loginUrl)}
                shortcut={platformShortcut(["cmd"], "c")}
              />
            )}
            <Action
              title="Cancel Login"
              icon={Icon.XMarkCircle}
              onAction={() => loginRef.current?.cancel()}
              shortcut={platformShortcut(["cmd"], ".")}
            />
          </ActionPanel>
        }
      />
    );
  }

  if (authState === "not-installed") {
    return (
      <List>
        <List.EmptyView
          icon={Icon.XMarkCircle}
          title="Proton Pass CLI Not Installed"
          description="You need to install the Proton Pass CLI to use this extension. Click below to learn how to install it."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Installation Guide" url={PROTON_PASS_CLI_DOCS} icon={Icon.Globe} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  if (authState === "not-authenticated") {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Lock}
          title="Not Logged In"
          description="Use browser login (default pass-cli flow). Terminal login remains available as a fallback."
          actions={
            <ActionPanel>
              <Action title="Login with Browser" icon={Icon.Globe} onAction={handleBrowserLogin} />
              <Action
                title="Open Terminal Login (Fallback)"
                icon={Icon.Terminal}
                onAction={openTerminalForLogin}
                shortcut={platformShortcut(["cmd"], "t")}
              />
              <Action.OpenInBrowser
                title="View CLI Documentation"
                url={PROTON_PASS_CLI_DOCS}
                icon={Icon.Globe}
                shortcut={platformShortcut(["cmd"], "d")}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List>
      <List.EmptyView
        icon={Icon.CheckCircle}
        title="You're Logged In"
        description="You are successfully authenticated with Proton Pass. You can now use other commands to search and manage your vaults."
        actions={
          <ActionPanel>
            <Action title="Re-Run Browser Login" icon={Icon.Globe} onAction={handleBrowserLogin} />
            <Action.OpenInBrowser
              title="View CLI Documentation"
              url={PROTON_PASS_CLI_DOCS}
              icon={Icon.Globe}
              shortcut={platformShortcut(["cmd"], "d")}
            />
          </ActionPanel>
        }
      />
    </List>
  );
}
