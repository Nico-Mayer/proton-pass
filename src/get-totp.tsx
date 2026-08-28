import { List, ActionPanel, Action, Icon, showToast, Toast, Clipboard, Color, getPreferenceValues } from "@raycast/api";
import { useState, useEffect, useRef } from "react";
import { listItems, getTotp } from "./lib/pass-cli";
import { Item } from "./lib/types";
import { getItemIcon, getTotpRemainingSeconds, formatTotpCode } from "./lib/utils";
import { getCachedItems, setCachedItems } from "./lib/cache";
import { renderErrorView } from "./lib/error-views";
import { useGatedData } from "./lib/use-gated-data";
import { totpFromUri } from "./lib/totp";
import { platformShortcut } from "./lib/shortcuts";

interface TotpItem extends Item {
  currentTotp?: string;
}

function getTotpTimeStep(): number {
  return Math.floor(Date.now() / 30_000);
}

export default function Command() {
  const preferences = getPreferenceValues();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(getTotpRemainingSeconds());

  const {
    data: items = [],
    isLoading,
    error,
    load: loadTotpItems,
    setData: setItems,
  } = useGatedData<Item[], TotpItem[]>({
    loadCached: async () => (await getCachedItems()) ?? undefined,
    loadFresh: () => listItems(),
    saveCache: setCachedItems,
    // Deliberately cheap: refreshTotpCodes fills the codes in as a second stage,
    // so the list appears immediately with placeholders.
    transform: async (all) => all.filter((item) => item.hasTotp).map((item) => ({ ...item, currentTotp: undefined })),
    notAuthenticatedMessage: "Not authenticated. Please log in to Proton Pass.",
  });
  const intervalRef = useRef<NodeJS.Timeout | undefined>(undefined);
  const itemsRef = useRef<TotpItem[]>([]);
  const currentTimeStepRef = useRef<number>(getTotpTimeStep());
  const isRefreshingRef = useRef(false);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    loadTotpItems().then(refreshTotpCodes);

    intervalRef.current = setInterval(() => {
      const now = Math.floor(Date.now() / 1000);
      setRemainingSeconds(30 - (now % 30));

      const nextTimeStep = getTotpTimeStep();
      if (nextTimeStep !== currentTimeStepRef.current) {
        currentTimeStepRef.current = nextTimeStep;
        refreshTotpCodes();
      }
    }, 1000);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  async function refreshTotpCodes() {
    if (isRefreshingRef.current) return;

    isRefreshingRef.current = true;
    setIsRefreshing(true);
    try {
      const currentItems = itemsRef.current;
      const now = Math.floor(Date.now() / 1000);
      const updatedItems = await Promise.all(
        currentItems.map(async (item) => {
          // The listing already carried the secret, so computing the code costs
          // nothing. Falling back to the CLI covers items restored from cache,
          // which deliberately does not keep the secret.
          if (item.totpUri) {
            try {
              return { ...item, currentTotp: totpFromUri(item.totpUri, now) };
            } catch {
              // Fall through to the CLI rather than dropping the code.
            }
          }
          try {
            return { ...item, currentTotp: await getTotp(item.shareId, item.itemId) };
          } catch {
            return item;
          }
        }),
      );
      setItems(updatedItems);
      itemsRef.current = updatedItems;
    } finally {
      isRefreshingRef.current = false;
      setIsRefreshing(false);
    }
  }

  const errorView = renderErrorView(error?.type ?? null, loadTotpItems, "Load TOTP Items");
  if (errorView) return errorView;

  async function copyTotp(totp: string, title: string) {
    await Clipboard.copy(totp, { transient: preferences.copyPasswordTransient ?? true });
    showToast({ style: Toast.Style.Success, title: "TOTP Copied", message: title });
  }

  function getTimerColor(): Color {
    if (remainingSeconds > 10) return Color.Green;
    if (remainingSeconds > 5) return Color.Yellow;
    return Color.Red;
  }

  return (
    <List isLoading={isLoading || isRefreshing} searchBarPlaceholder="Search TOTP items...">
      <List.Section title="TOTP Codes" subtitle={isRefreshing ? "Refreshing..." : `Refreshing in ${remainingSeconds}s`}>
        {items.map((item) => (
          <List.Item
            key={`${item.shareId}-${item.itemId}`}
            icon={getItemIcon(item.type)}
            title={item.title}
            subtitle={item.vaultName}
            accessories={[
              {
                tag: {
                  value: item.currentTotp ? formatTotpCode(item.currentTotp) : "---",
                  color: getTimerColor(),
                },
              },
              { text: `${remainingSeconds}s`, icon: Icon.Clock },
            ]}
            actions={
              <ActionPanel>
                {item.currentTotp && (
                  <Action
                    title="Copy TOTP Code"
                    icon={Icon.Clipboard}
                    onAction={() => copyTotp(item.currentTotp!, item.title)}
                  />
                )}
                <Action
                  title="Refresh Codes"
                  icon={Icon.ArrowClockwise}
                  shortcut={platformShortcut(["cmd"], "r")}
                  onAction={refreshTotpCodes}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      {items.length === 0 && !isLoading && !error && (
        <List.EmptyView icon={Icon.Clock} title="No TOTP Items" description="None of your items have TOTP configured" />
      )}
    </List>
  );
}
