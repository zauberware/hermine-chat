import { useEffect, useState } from "react";
import { loadOrCreateConversation, type IConversation } from "./api";
import type { WidgetSettings } from "./settings";

/** Loads the visitor's conversation, or starts one, the first time it is `needed`. */
export function useConversation(settings: WidgetSettings, needed: boolean) {
  const { accountId, agentSlug, target } = settings;
  const [conversation, setConversation] = useState<IConversation>();
  const [wanted, setWanted] = useState(needed);
  if (needed && !wanted) setWanted(true);

  useEffect(() => {
    if (!wanted) return;
    let outdated = false;
    loadOrCreateConversation(accountId, agentSlug, target)
      .catch((error: unknown) => {
        // Without its text, which can name the conversation. A wrapper of the
        // page around fetch can reject with anything, also with nothing.
        const name = error instanceof Error ? error.name : "";
        console.error("HermineChat: could not load the chat.", name);
        return undefined;
      })
      .then((loaded) => {
        if (!outdated) setConversation(loaded);
      });
    return () => {
      outdated = true;
    };
  }, [wanted, accountId, agentSlug, target]);

  return conversation;
}
