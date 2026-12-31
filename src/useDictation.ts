import { useLayoutEffect, useRef, useState } from "react";
import { Refused, TooManyRequests, transcribe } from "./api";
import type { WidgetSettings } from "./settings";
import { createFetchConfig } from "./utils";

const MAX_RECORDING_MS = 5 * 60_000;
/** The server does not always say that it has failed. */
const GIVE_UP_MS = 2 * 60_000;

/** The first format that the browser and the server know. Undefined where the browser cannot record, also on a page without HTTPS. */
const recordingType = () =>
  navigator.mediaDevices && typeof MediaRecorder !== "undefined"
    ? ["audio/webm;codecs=opus", "audio/mp4"].find((type) =>
        MediaRecorder.isTypeSupported(type),
      )
    : undefined;

type Failure =
  | "dictationEmpty"
  | "dictationFailed"
  | "dictationRefused"
  | "microphoneDenied"
  | "microphoneFailed"
  | "tooManyRequests";

const microphoneFailure = (error: unknown): Failure =>
  (error as Error | undefined)?.name === "NotAllowedError"
    ? "microphoneDenied"
    : "microphoneFailed";

const failureOf = (error: unknown): Failure =>
  error instanceof Refused
    ? "dictationRefused"
    : error instanceof TooManyRequests
      ? "tooManyRequests"
      : "dictationFailed";

/** Turns what the visitor says into a text. */
export function useDictation(
  { accountId, agentSlug, target }: WidgetSettings,
  conversationId: string,
  onText: (text: string) => void,
) {
  /** The microphone, while it is recorded. */
  const [stream, setStream] = useState<MediaStream>();
  const [transcribing, setTranscribing] = useState(false);
  const [failure, setFailure] = useState<Failure>();
  const recorder = useRef<MediaRecorder>(undefined);
  /** From the click on the microphone until there is a text. */
  const attempt = useRef<AbortController>(undefined);

  /** Ends the attempt, whatever it is at. The microphone must not stay on. */
  const reset = (reason?: Failure) => {
    attempt.current?.abort();
    attempt.current = undefined;
    recorder.current = undefined;
    setStream(undefined);
    setTranscribing(false);
    setFailure(reason);
  };
  // When the chat is closed, too.
  useLayoutEffect(() => () => reset(), []);

  /** Before the server has done it, the field is back for the focus. */
  const finish = () => {
    recorder.current = undefined;
    setStream(undefined);
    setTranscribing(true);
  };

  /** Resolves when the recording has ended, by the visitor or on its own. */
  const record = async (microphone: MediaStream, signal: AbortSignal) => {
    // The chat can be closed while the browser asks the visitor.
    signal.throwIfAborted();
    const media = new MediaRecorder(microphone, { mimeType: recordingType() });
    const pieces: Blob[] = [];
    media.ondataavailable = ({ data }) => pieces.push(data);
    const ended = new Promise((resolve, reject) => {
      media.onstop = resolve;
      signal.addEventListener("abort", reject);
    });
    media.start();
    recorder.current = media;
    setStream(microphone);
    const limit = setTimeout(() => media.stop(), MAX_RECORDING_MS);
    await ended.finally(() => clearTimeout(limit));
    return new Blob(pieces, { type: media.mimeType });
  };

  const start = async () => {
    const controller = new AbortController();
    const { signal } = controller;
    attempt.current = controller;
    setFailure(undefined);
    let microphone: MediaStream | undefined;
    let timer;
    try {
      microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recording = await record(microphone, signal).finally(() =>
        microphone?.getTracks().forEach((track) => track.stop()),
      );
      finish();
      timer = setTimeout(() => controller.abort(), GIVE_UP_MS);
      const text = await transcribe(
        recording,
        conversationId,
        target,
        createFetchConfig(agentSlug, accountId),
        signal,
      );
      if (attempt.current !== controller) return;
      reset(text ? undefined : "dictationEmpty");
      if (text) onText(text);
    } catch (error) {
      if (attempt.current === controller) {
        reset(microphone ? failureOf(error) : microphoneFailure(error));
      }
    } finally {
      clearTimeout(timer);
    }
  };

  return {
    possible: recordingType() !== undefined,
    stream,
    transcribing,
    failure,
    dismissFailure: () => setFailure(undefined),
    /** Starts a recording or finishes it. */
    toggle: () => {
      if (recorder.current) {
        recorder.current.stop();
        finish();
      } else if (!attempt.current) start();
    },
  };
}
