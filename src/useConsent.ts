import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { WidgetSettings } from "./settings";
import { keyFor, readJson, storage } from "./utils/storage";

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
    const given = readJson(key);
    const age = Date.now() - given?.at;
    const { privacyDisclaimerTtlHours: hours = Infinity } = settings;
    return age < hours * HOUR_MS ? given.notice : undefined;
  };

  useEffect(() => {
    // Withdrawn in another tab.
    const onStorage = (event: StorageEvent) => {
      if (event.key === key && !event.newValue) setAgreedTo(undefined);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [key]);

  /** Without a notice there is nothing to agree to. */
  const accepted = notice !== undefined && (!notice.trim() || agreedTo === notice);
  const latest = useRef(accepted);
  useLayoutEffect(() => {
    latest.current = accepted;
  });

  return {
    accepted,
    /** For what waits for something else first. The consent can be over then. */
    isAccepted: useCallback(() => latest.current, []),
    /** For every opening. An open chat keeps its consent, also when the time is up. */
    check: () => setAgreedTo(read()),
    accept: () => {
      storage.setItem(key, JSON.stringify({ at: Date.now(), notice }));
      setAgreedTo(notice);
    },
    withdraw: () => {
      storage.removeItem(key);
      // Version 1 would go on with its own, if the page went back to it.
      storage.removeItem("hermine_chat_privacy_accepted");
      setAgreedTo(undefined);
    },
  };
}
