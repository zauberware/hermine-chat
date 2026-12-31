import { useLayoutEffect, useRef, useState } from "react";
import { failureOf, transcribe } from "./api";
import type { Server } from "./useMessages";

const MAX_RECORDING_MS = 5 * 60_000;
/** The server does not always say that it has failed. */
const GIVE_UP_MS = 2 * 60_000;
/** Enough for a voice. By default the file is almost three times as large. */
const BITS_PER_SECOND = 48_000;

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

/** Turns what the visitor says into a text. */
export function useDictation(server: Server, onText: (text: string) => void) {
  /** Set while it records. */
  const [recorder, setRecorder] = useState<MediaRecorder>();
  const [transcribing, setTranscribing] = useState(false);
  const [failure, setFailure] = useState<Failure>();
  /** From the click on the microphone until there is a text. */
  const attempt = useRef<AbortController>(undefined);

  /** Ends the attempt, whatever it is at. The microphone must not stay on. */
  const reset = (reason?: Failure) => {
    attempt.current?.abort();
    attempt.current = undefined;
    setRecorder(undefined);
    setTranscribing(false);
    setFailure(reason);
  };
  // When the chat is closed, too.
  useLayoutEffect(() => () => reset(), []);

  /** Before the server has done it, the field is back for the focus. */
  const finish = () => {
    setRecorder(undefined);
    setTranscribing(true);
  };

  /** Resolves when the recording has ended, by the visitor or on its own. */
  const record = async (microphone: MediaStream, signal: AbortSignal) => {
    // The chat can be closed while the browser asks the visitor.
    signal.throwIfAborted();
    const media = new MediaRecorder(microphone, {
      mimeType: recordingType(),
      audioBitsPerSecond: BITS_PER_SECOND,
    });
    const pieces: Blob[] = [];
    media.ondataavailable = ({ data }) => pieces.push(data);
    const ended = new Promise((resolve, reject) => {
      media.onstop = resolve;
      signal.addEventListener("abort", reject);
    });
    media.start();
    setRecorder(media);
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
      const text = await transcribe(recording, ...server, signal);
      if (attempt.current !== controller) return;
      reset(text ? undefined : "dictationEmpty");
      if (text) onText(text);
    } catch (error) {
      if (attempt.current === controller) {
        reset(
          microphone
            ? failureOf(error, "dictationRefused", "dictationFailed")
            : microphoneFailure(error),
        );
      }
    } finally {
      clearTimeout(timer);
    }
  };

  /** Ends the recording, or does not wait for the microphone any more. */
  const release = () => {
    if (recorder) {
      recorder.stop();
      finish();
    } else if (!transcribing) reset();
  };

  return {
    possible: recordingType() !== undefined,
    stream: recorder?.stream,
    transcribing,
    failure,
    dismissFailure: () => setFailure(undefined),
    /** Starts a recording or finishes it. */
    toggle: () => {
      if (recorder) release();
      else if (!attempt.current) start();
    },
    release,
  };
}
