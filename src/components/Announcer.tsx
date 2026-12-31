import { useEffect, useRef, useState, type RefObject } from "react";
import type { IMessage, IStep } from "../api";
import { language, t } from "../translations";
import { hasFailed } from "./Message";

/** Then it is spoken. Whoever reads on in the chat should not find the answer twice. */
const FORGET_MS = 5000;

/**
 * Tells a screen reader what the messages show: each step of an answer, and its text once
 * it is complete. The messages are silent themselves, they would be read in pieces.
 */
export function Announcer({
  last,
  steps,
  refused,
  answer,
}: {
  last?: IMessage;
  /** What the assistant does for the answer that is being written. */
  steps: IStep[];
  /** The last question or the wish for a new answer has failed. The old answer is back then. */
  refused: boolean;
  /** Where the last message is shown. */
  answer: RefObject<HTMLElement | null>;
}) {
  const running = last?.is_finished === false;
  const wasRunning = useRef(running);
  /** The last message that was complete. */
  const known = useRef(running ? undefined : last);
  const [text, setText] = useState("");

  useEffect(() => {
    if (running) {
      setText("");
    } else {
      const { id, result } = known.current ?? {};
      const isNew = last?.id !== id || last?.result !== result;
      // It is the same after a stop, or when the same text was written again. And a new one
      // can come although the widget has taken the request for lost. What was said in a call
      // has been heard.
      if (wasRunning.current ? isNew || !refused : isNew && !last?.voice_session_id) {
        setText(
          isNew || !last || hasFailed(last)
            ? (answer.current?.innerText ?? "")
            : t("sameAnswer"),
        );
      }
      known.current = last;
    }
    wasRunning.current = running;
  }, [running, last?.id, last?.result]);
  useEffect(() => {
    if (!text) return;
    const timer = setTimeout(() => setText(""), FORGET_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const step = steps.filter(({ state }) => state === "running").at(-1) ?? steps.at(-1);
  return (
    <p
      role="status"
      // The text of an answer can be in any language.
      lang={
        running || (last && hasFailed(last)) || text === t("sameAnswer")
          ? language()
          : undefined
      }
      className="sr-only"
    >
      {running ? (step?.label ?? t("answering")) : text}
    </p>
  );
}
