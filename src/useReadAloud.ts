import { useLayoutEffect, useRef, useState } from "react";
import { failureOf, loadSpeech } from "./api/voice";
import type { Server } from "./useMessages";
import { reported } from "./utils/errorReporting";

/** The server does not say that it has failed. */
const GIVE_UP_MS = 90_000;

export type SpeechState =
  | "speechPreparing"
  | "playing"
  | "speechFailed"
  | "speechRefused"
  | "tooManyRequests";

/**
 * Safari on an iPhone mutes Web Audio in silent mode, unless the page says that it plays
 * something. Returns how to give the page its own setting back.
 */
const playInSilentMode = () => {
  const { audioSession } = navigator as { audioSession?: { type: string } };
  if (!audioSession) return () => {};
  const { type } = audioSession;
  audioSession.type = "playback";
  return () => {
    audioSession.type = type;
  };
};

/** Reads answers aloud, one at a time. With Web Audio, pages forbid an audio element with our address. */
export function useReadAloud(server: Server) {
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
    setSpeech({ answerId, state: "speechPreparing" });
    const timer = setTimeout(() => controller.abort(), GIVE_UP_MS);
    try {
      // In the click itself. Later, Safari does not take it as a wish of the visitor.
      const context = new AudioContext();
      context.resume().catch(() => {});
      const restore = playInSilentMode();
      signal.addEventListener("abort", () => {
        context.close();
        restore();
      });
      const file = await loadSpeech(answerId, ...server, signal);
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
      setSpeech({
        answerId,
        state: failureOf(error, "speechRefused", "speechFailed"),
      });
    } finally {
      clearTimeout(timer);
    }
  };

  return { speech, start, stop };
}
