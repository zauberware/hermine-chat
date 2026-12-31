import { useEffect, useState } from "react";
import {
  loadOrCreateConversation,
  resetLocalConversation,
  type IConversation,
} from "./api";
import type { WidgetSettings } from "./settings";

/** Loads the visitor's conversation, or starts one, the first time it is `needed`. */
export function useConversation(settings: WidgetSettings, needed: boolean) {
  const { accountId, agentSlug, target } = settings;
  // While a new one is loading, the last one still tells who the agent is.
  const [conversation, setConversation] = useState<IConversation>();
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(
    "loading",
  );
  /** A new object starts the next try. */
  const [request, setRequest] = useState<{ fresh: boolean } | undefined>(
    needed ? { fresh: false } : undefined,
  );
  if (needed && !request) setRequest({ fresh: false });

  useEffect(() => {
    if (!request) return;
    let outdated = false;
    const load = async () => {
      if (request.fresh) resetLocalConversation();
      return loadOrCreateConversation(accountId, agentSlug, target);
    };
    load()
      // The api has reported why there is none.
      .catch(() => undefined)
      .then((loaded) => {
        if (outdated) return;
        if (loaded) setConversation(loaded);
        setStatus(loaded ? "ready" : "failed");
      });
    return () => {
      outdated = true;
    };
  }, [request, accountId, agentSlug, target]);

  const start = (fresh: boolean) => {
    if (status === "loading") return;
    setStatus("loading");
    setRequest({ fresh });
  };

  return {
    conversation,
    status,
    tryAgain: () => start(false),
    startNew: () => start(true),
  };
}
