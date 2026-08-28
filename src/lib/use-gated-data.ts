import { useRef, useState } from "react";
import { checkDataAccess } from "./pass-cli";
import { PassCliError } from "./types";

interface GatedDataOptions<TRaw, TDisplay> {
  loadCached: () => Promise<TRaw | undefined>;
  loadFresh: () => Promise<TRaw>;
  saveCache: (value: TRaw) => Promise<void>;
  // Applied to both the cached and the fresh result. Defaults to identity.
  transform?: (value: TRaw) => Promise<TDisplay>;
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
// `error` is a PassCliError everywhere, so they all report the same way.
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
      // Cached content on screen outlives a failed refresh.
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
