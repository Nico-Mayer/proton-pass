import { useRef, useState } from "react";
import { checkDataAccess } from "./pass-cli";
import { PassCliError } from "./types";

interface GatedDataOptions<TRaw, TDisplay> {
  // Cached content, or undefined when nothing is cached yet.
  loadCached: () => Promise<TRaw | undefined>;
  loadFresh: () => Promise<TRaw>;
  saveCache: (value: TRaw) => Promise<void>;
  // Applied to both the cached and the fresh result, so a command that displays
  // something derived from what it loads — Get TOTP Code filters to items with a
  // TOTP and fetches a code for each — does that work in one place rather than
  // duplicating it across the two paths. Defaults to identity.
  transform?: (value: TRaw) => Promise<TDisplay>;
  // When false, showing cached content ends the load rather than refreshing.
  backgroundRefreshEnabled?: boolean;
  notAuthenticatedMessage: string;
}

interface GatedData<TDisplay> {
  data: TDisplay | undefined;
  isLoading: boolean;
  error: PassCliError | null;
  load: () => Promise<void>;
  setData: React.Dispatch<React.SetStateAction<TDisplay | undefined>>;
}

// The gate-load-cache-error sequence the data commands each re-implemented.
//
// `error` is a PassCliError everywhere rather than a bare type in some commands
// and an object in others, so every command reports an absent session the same
// way and none of them loses the message.
export function useGatedData<TRaw, TDisplay = TRaw>(options: GatedDataOptions<TRaw, TDisplay>): GatedData<TDisplay> {
  const [data, setData] = useState<TDisplay | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<PassCliError | null>(null);
  const hasLoadedFromCache = useRef(false);

  async function apply(value: TRaw): Promise<TDisplay> {
    return options.transform ? options.transform(value) : (value as unknown as TDisplay);
  }

  async function load(): Promise<void> {
    setError(null);

    const cached = await options.loadCached();
    if (cached !== undefined && !hasLoadedFromCache.current) {
      setData(await apply(cached));
      setIsLoading(false);
      hasLoadedFromCache.current = true;

      if (options.backgroundRefreshEnabled === false) return;
    }

    try {
      if (!(await checkDataAccess())) {
        setError(new PassCliError(options.notAuthenticatedMessage, "not_authenticated"));
        setIsLoading(false);
        return;
      }

      const fresh = await options.loadFresh();
      await options.saveCache(fresh);
      setData(await apply(fresh));
    } catch (err: unknown) {
      // Cached content already on screen outlives a failed refresh: replacing it
      // with an error view would be a downgrade for the user.
      if (hasLoadedFromCache.current) return;
      setError(
        err instanceof PassCliError
          ? err
          : new PassCliError(err instanceof Error ? err.message : "An unknown error occurred", "unknown"),
      );
    } finally {
      setIsLoading(false);
    }
  }

  return { data, isLoading, error, load, setData };
}
