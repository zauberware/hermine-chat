import { useLayoutEffect, useState } from "react";
import { storage } from "./utils/storage";

/** The same key as in version 1, so that a consent given there still holds. */
const KEY = "hermine_chat_privacy_accepted";
const HOUR_MS = 60 * 60 * 1000;

const holds = (ttlHours: number) => {
  const given = storage.getItem(KEY);
  // The first releases of version 1 did not store the time.
  if (given === "true") return ttlHours === Infinity;
  return Date.now() - parseInt(given ?? "", 10) < ttlHours * HOUR_MS;
};

/** Whether the visitor has agreed to the privacy notice. */
export function useConsent(ttlHours = Infinity) {
  const [accepted, setAccepted] = useState(false);
  // Runs again at every opening, a closed chat is a hidden <Activity>.
  // An open chat keeps its consent, also when the time is up.
  useLayoutEffect(() => setAccepted(holds(ttlHours)), [ttlHours]);

  const accept = () => {
    storage.setItem(KEY, String(Date.now()));
    setAccepted(true);
  };
  return { accepted, accept };
}
