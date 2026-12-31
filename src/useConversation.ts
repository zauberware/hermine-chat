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
      // The api has written to the console why there is none.
      .catch(() => undefined)
      .then((loaded) => {
        if (!outdated) setConversation(loaded);
      });
    return () => {
      outdated = true;
    };
  }, [wanted, accountId, agentSlug, target]);

  return conversation;
}
