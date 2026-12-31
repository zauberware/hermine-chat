import { useEffect, useState } from "react";

/** Loads something from the server the first time it is `needed`. */
export function useLoaded<T>(
  needed: boolean,
  load: (fresh: boolean) => Promise<T | undefined>,
) {
  // Stays while a new one is loading.
  const [value, setValue] = useState<T>();
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(
    "loading",
  );
  /** A new object starts the next try. */
  const [request, setRequest] = useState<{ fresh: boolean }>();
  if (needed && !request) setRequest({ fresh: false });

  useEffect(() => {
    if (!request) return;
    let outdated = false;
    load(request.fresh)
      .catch((error: unknown) => {
        // Without its text, which can name the conversation. A wrapper of the
        // page around fetch can reject with anything, also with nothing.
        const name = error instanceof Error ? error.name : "";
        console.error("HermineChat: could not load the chat.", name);
        return undefined;
      })
      .then((loaded) => {
        if (outdated) return;
        if (loaded) setValue(loaded);
        setStatus(loaded ? "ready" : "failed");
      });
    return () => {
      outdated = true;
    };
  }, [request]);

  const start = (fresh: boolean) => {
    if (status === "loading") return;
    setStatus("loading");
    setRequest({ fresh });
  };

  return {
    value,
    status,
    tryAgain: () => start(request?.fresh ?? false),
    /** Loads another one, in place of the one there is. */
    startNew: () => start(true),
    /** Loads the next one when it is needed. That can be at once. */
    forget: () => {
      setValue(undefined);
      setStatus("loading");
      setRequest(undefined);
    },
  };
}
