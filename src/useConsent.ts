import { useEffect, useState } from "react";
import type { WidgetSettings } from "./settings";
import { keyFor, storage } from "./utils/storage";

// The consent of version 1 does not count: it names neither the agent nor the notice.
const NAME = "hermine_chat_consent";
const HOUR_MS = 60 * 60 * 1000;

/** Whether the visitor has agreed to the privacy notice of the agent, in exactly these words. */
export function useConsent(
  settings: WidgetSettings,
  /** Not set as long as it is not known. */
  notice?: string,
) {
  const key = keyFor(NAME, settings);
  /** The notice the visitor has agreed to. */
  const [agreedTo, setAgreedTo] = useState<string>();

  const read = (): string | undefined => {
    try {
      const given = JSON.parse(storage.getItem(key) ?? "null");
      const age = Date.now() - given?.at;
      const { privacyDisclaimerTtlHours: hours = Infinity } = settings;
      return age < hours * HOUR_MS ? given.notice : undefined;
    } catch {
      return undefined;
    }
  };

  useEffect(() => {
    // Withdrawn in another tab.
    const onStorage = (event: StorageEvent) => {
      if (event.key === key && !event.newValue) setAgreedTo(undefined);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [key]);

  return {
    /** Without a notice there is nothing to agree to. */
    accepted: notice !== undefined && (!notice.trim() || agreedTo === notice),
    /** For every opening. An open chat keeps its consent, also when the time is up. */
    check: () => setAgreedTo(read()),
    accept: () => {
      storage.setItem(key, JSON.stringify({ at: Date.now(), notice }));
      setAgreedTo(notice);
    },
    withdraw: () => {
      storage.removeItem(key);
      setAgreedTo(undefined);
    },
  };
}
