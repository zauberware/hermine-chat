import { useEffect, useRef, useState } from "react";

/** Loads something from the server the first time it is `needed`. Starts no request before. */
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
  const [request, setRequest] = useState({ fresh: false });
  /** The answer to any other one comes too late. */
  const newest = useRef(request);
  const started = useRef<object>(undefined);

  useEffect(() => {
    if (!needed || started.current === request) return;
    started.current = request;
    load(request.fresh)
      .catch((error: unknown) => {
        // Without its text, which can name the conversation. A wrapper of the
        // page around fetch can reject with anything, also with nothing.
        const name = error instanceof Error ? error.name : "";
        console.error("HermineChat: loading failed.", name);
        return undefined;
      })
      .then((loaded) => {
        if (newest.current !== request) return;
        if (loaded) setValue(loaded);
        setStatus(loaded ? "ready" : "failed");
      });
  }, [needed, request]);

  const next = (fresh: boolean) => {
    newest.current = { fresh };
    setStatus("loading");
    setRequest(newest.current);
  };
  const start = (fresh: boolean) => {
    if (status !== "loading") next(fresh);
  };

  return {
    value,
    status,
    tryAgain: () => start(request.fresh),
    /** Loads another one, in place of the one there is. */
    startNew: () => start(true),
    /** Loads the next one when it is needed. That can be at once. */
    forget: () => {
      setValue(undefined);
      next(false);
    },
  };
}
