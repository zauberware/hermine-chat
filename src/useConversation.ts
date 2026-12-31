import { useEffect, useState } from "react";
import { loadOrCreateConversation, type IConversation } from "./api";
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
  const [request, setRequest] = useState<{ fresh: boolean }>();
  if (needed && !request) setRequest({ fresh: false });

  useEffect(() => {
    if (!request) return;
    let outdated = false;
    loadOrCreateConversation(accountId, agentSlug, target, request.fresh)
      .catch((error: unknown) => {
        // Without its text, which can name the conversation. A wrapper of the
        // page around fetch can reject with anything, also with nothing.
        const name = error instanceof Error ? error.name : "";
        console.error("HermineChat: could not load the chat.", name);
        return undefined;
      })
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
    tryAgain: () => start(request?.fresh ?? false),
    startNew: () => start(true),
  };
}
