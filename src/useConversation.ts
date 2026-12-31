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
      .catch((error: Error) => {
        // Without its text, which can name the conversation.
        console.error("HermineChat: could not load the chat.", error.name);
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
