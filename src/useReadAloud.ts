import { useLayoutEffect, useRef, useState } from "react";
import { loadSpeech, Refused, TooManyRequests } from "./api";
import type { WidgetSettings } from "./settings";
import { createFetchConfig } from "./utils";
import { reported } from "./utils/errorReporting";

/** The server does not say that it has failed. */
const GIVE_UP_MS = 90_000;

export type SpeechState =
  | "preparing"
  | "playing"
  | "speechFailed"
  | "speechRefused"
  | "tooManyRequests";

/** Safari on an iPhone mutes Web Audio in silent mode, unless the page says that it plays something. */
const setAudioSession = (type: "playback" | "auto") => {
  const { audioSession } = navigator as { audioSession?: { type: string } };
  if (audioSession) audioSession.type = type;
};

/** Reads answers aloud, one at a time. With Web Audio, pages forbid an audio element with our address. */
export function useReadAloud(
  { accountId, agentSlug, target }: WidgetSettings,
  conversationId: string,
) {
  /** What was asked for last. */
  const [speech, setSpeech] = useState<{ answerId: string; state: SpeechState }>();
  const attempt = useRef<AbortController>(undefined);

  const stop = () => {
    attempt.current?.abort();
    attempt.current = undefined;
    setSpeech(undefined);
  };
  // When the chat is closed, too.
  useLayoutEffect(() => stop, []);

  const start = async (answerId: string) => {
    stop();
    const controller = new AbortController();
    const { signal } = controller;
    attempt.current = controller;
    setSpeech({ answerId, state: "preparing" });
    // In the click itself. Later, Safari does not take it as a wish of the visitor.
    const context = new AudioContext();
    context.resume().catch(() => {});
    setAudioSession("playback");
    signal.addEventListener("abort", () => {
      context.close();
      setAudioSession("auto");
    });
    const timer = setTimeout(() => controller.abort(), GIVE_UP_MS);
    try {
      const file = await loadSpeech(
        answerId,
        conversationId,
        target,
        createFetchConfig(agentSlug, accountId),
        signal,
      );
      const sound = context.createBufferSource();
      sound.buffer = await reported(context.decodeAudioData(file));
      signal.throwIfAborted();
      sound.connect(context.destination);
      sound.onended = () => {
        if (attempt.current === controller) stop();
      };
      sound.start();
      setSpeech({ answerId, state: "playing" });
    } catch (error) {
      if (attempt.current !== controller) return;
      stop();
      const state =
        error instanceof Refused
          ? "speechRefused"
          : error instanceof TooManyRequests
            ? "tooManyRequests"
            : "speechFailed";
      setSpeech({ answerId, state });
    } finally {
      clearTimeout(timer);
    }
  };

  return { speech, start, stop };
}
