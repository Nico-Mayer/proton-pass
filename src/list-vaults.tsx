import { List, ActionPanel, Action, Icon, showToast, Toast, Color, getPreferenceValues, open } from "@raycast/api";
import { useState, useEffect, useRef } from "react";
import { listVaults, listItems, startBrowserLogin, countVaultItems } from "./lib/pass-cli";
import { Vault, Item, VaultRole } from "./lib/types";
import { getItemIcon } from "./lib/utils";
import { useGatedData } from "./lib/use-gated-data";
import { renderErrorView } from "./lib/error-views";
import { getCachedVaults, setCachedVaults, getCachedItemsForVault, setCachedItemsForVault } from "./lib/cache";
import { openTerminalForLogin } from "./lib/terminal";
import { platformShortcut } from "./lib/shortcuts";

function VaultItems({ vault, backgroundRefreshEnabled }: { vault: Vault; backgroundRefreshEnabled: boolean }) {
  const [items, setItems] = useState<Item[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const hasLoadedFromCache = useRef(false);

  useEffect(() => {
    loadVaultItems();
  }, []);

  async function loadVaultItems() {
    const cachedItems = await getCachedItemsForVault(vault.shareId);
    if (cachedItems && !hasLoadedFromCache.current) {
      setItems(cachedItems);
      setIsLoading(false);
      hasLoadedFromCache.current = true;

      if (!backgroundRefreshEnabled) {
        return;
      }
    }

    try {
      const freshItems = await listItems(vault.shareId);
      setItems(freshItems);
      await setCachedItemsForVault(vault.shareId, freshItems);
    } catch (error: unknown) {
      if (!hasLoadedFromCache.current) {
        const message = error instanceof Error ? error.message : "An unknown error occurred";
        await showToast({
          style: Toast.Style.Failure,
          title: "Failed to load items",
          message,
        });
      }
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <List isLoading={isLoading} navigationTitle={vault.name} searchBarPlaceholder="Search items...">
      {items.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.Folder}
          title="No Items in This Vault"
          description="This vault is empty or contains no visible items."
        />
      ) : (
        items.map((item) => (
          <List.Item
            key={`${item.shareId}-${item.itemId}`}
            icon={getItemIcon(item.type)}
            title={item.title}
            subtitle={item.username || item.email}
            accessories={[item.hasTotp ? { icon: Icon.Clock, tooltip: "Has TOTP" } : {}, { text: item.type }].filter(
              (acc) => Object.keys(acc).length > 0,
            )}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard
                  title="Copy Title"
                  content={item.title}
                  shortcut={platformShortcut(["cmd"], "c")}
                />
                {item.username && (
                  <Action.CopyToClipboard
                    title="Copy Username"
                    content={item.username}
                    shortcut={platformShortcut(["cmd", "shift"], "u")}
                  />
                )}
                {item.email && (
                  <Action.CopyToClipboard
                    title="Copy Email"
                    content={item.email}
                    shortcut={platformShortcut(["cmd", "shift"], "e")}
                  />
                )}
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}

export default function Command() {
  const preferences = getPreferenceValues<Preferences>();
  const backgroundRefreshEnabled = preferences.enableBackgroundRefresh ?? true;

  const {
    data: vaults = [],
    isLoading,
    error,
    load: loadVaults,
    setData: setVaults,
  } = useGatedData<Vault[]>({
    loadCached: async () => (await getCachedVaults()) ?? undefined,
    loadFresh: listVaults,
    saveCache: setCachedVaults,
    backgroundRefreshEnabled,
    notAuthenticatedMessage: "Not authenticated. Please log in to Proton Pass.",
  });

  useEffect(() => {
    loadVaults().then(() => fillItemCounts());
  }, []);

  // One CLI call per vault, so fill counts in after the list is on screen.
  async function fillItemCounts() {
    const loaded = await getCachedVaults();
    await Promise.all(
      (loaded ?? []).map(async (vault) => {
        try {
          const itemCount = await countVaultItems(vault.shareId);
          setVaults((current) => (current ?? []).map((v) => (v.shareId === vault.shareId ? { ...v, itemCount } : v)));
        } catch {
          // A missing count is cosmetic.
        }
      }),
    );
  }

  async function handleBrowserLogin() {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Starting Proton Pass login",
      message: "Complete authentication in your browser",
    });

    try {
      const login = await startBrowserLogin();
      // No waiting state here, so open the URL and wait for the attempt.
      login.onUrl(async (url) => {
        toast.message = "Complete authentication in your browser";
        await open(url);
      });
      await login.completed;
      toast.style = Toast.Style.Success;
      toast.title = "Logged in";
      toast.message = "Reloading vaults";
      await loadVaults();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Failed to login";
      toast.style = Toast.Style.Failure;
      toast.title = "Login failed";
      toast.message = message;
    }
  }

  function getRoleIcon(role: VaultRole): Icon {
    switch (role) {
      case "owner":
        return Icon.Crown;
      case "manager":
        return Icon.PersonCircle;
      case "editor":
        return Icon.Pencil;
      case "viewer":
        return Icon.Eye;
      default:
        return Icon.Eye;
    }
  }

  function getRoleColor(role: VaultRole): Color {
    switch (role) {
      case "owner":
        return Color.Yellow;
      case "manager":
        return Color.Blue;
      case "editor":
        return Color.Green;
      case "viewer":
        return Color.SecondaryText;
      default:
        return Color.SecondaryText;
    }
  }

  // The login actions are what kept this command rendering errors inline. They
  // ride along as extraActions so the shared view can own the rest.
  const errorView = renderErrorView(
    error?.type ?? null,
    loadVaults,
    "Load Vaults",
    error?.type === "not_authenticated" ? (
      <>
        <Action title="Login with Browser" icon={Icon.Globe} onAction={handleBrowserLogin} />
        <Action title="Open Terminal Login (Fallback)" icon={Icon.Terminal} onAction={openTerminalForLogin} />
      </>
    ) : undefined,
  );
  if (errorView) return errorView;

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search vaults...">
      {vaults.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.Folder}
          title="No Vaults Found"
          description="You don't have any vaults yet or they couldn't be loaded."
        />
      ) : (
        vaults.map((vault) => (
          <List.Item
            key={vault.shareId}
            icon={Icon.Folder}
            title={vault.name}
            accessories={[
              ...(vault.itemCount === undefined
                ? []
                : [{ text: `${vault.itemCount} ${vault.itemCount === 1 ? "item" : "items"}` }]),
              {
                tag: {
                  value: vault.role,
                  color: getRoleColor(vault.role),
                },
                icon: getRoleIcon(vault.role),
                tooltip: `Role: ${vault.role}`,
              },
            ]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="View Items"
                  icon={Icon.List}
                  target={<VaultItems vault={vault} backgroundRefreshEnabled={backgroundRefreshEnabled} />}
                />
                <Action.CopyToClipboard
                  title="Copy Vault Name"
                  content={vault.name}
                  shortcut={platformShortcut(["cmd"], "c")}
                />
                <Action.CopyToClipboard
                  title="Copy Share ID"
                  content={vault.shareId}
                  shortcut={platformShortcut(["cmd", "shift"], "i")}
                />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
