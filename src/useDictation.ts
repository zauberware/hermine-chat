import { useLayoutEffect, useRef, useState } from "react";
import { failureOf, transcribe } from "./api/voice";
import type { Server } from "./useMessages";
import { captureMessage } from "./utils/errorReporting";
import {
  microphoneFailure,
  pageAllowsMicrophone,
  type MicrophoneFailure,
} from "./utils/microphone";

const MAX_RECORDING_MS = 5 * 60_000;
/** The server does not always say that it has failed. */
const GIVE_UP_MS = 2 * 60_000;
/** Enough for a voice. By default the file is almost three times as large. */
const BITS_PER_SECOND = 48_000;

/** The first format that the browser and the server know. Undefined where the browser cannot record. */
const recordingType = () =>
  typeof MediaRecorder !== "undefined"
    ? ["audio/webm;codecs=opus", "audio/mp4"].find((type) =>
        MediaRecorder.isTypeSupported(type),
      )
    : undefined;

export const canDictate = () => recordingType() !== undefined && pageAllowsMicrophone();

type Result =
  | MicrophoneFailure
  | "dictated"
  | "dictationEmpty"
  | "dictationFailed"
  | "dictationRefused"
  | "tooManyRequests";

/** Turns what the visitor says into a text. */
export function useDictation(server: Server, onText: (text: string) => void) {
  /** Set while it records. */
  const [recorder, setRecorder] = useState<MediaRecorder>();
  /** The browser may ask the visitor first, who can overlook that. */
  const [waiting, setWaiting] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  /** What came of the last attempt. */
  const [result, setResult] = useState<Result>();
  /** From the click on the microphone until there is a text. */
  const attempt = useRef<AbortController>(undefined);

  /** Ends the attempt, whatever it is at. The microphone must not stay on. */
  const reset = (next?: Result) => {
    attempt.current?.abort();
    attempt.current = undefined;
    setWaiting(false);
    setRecorder(undefined);
    setTranscribing(false);
    setResult(next);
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
    setWaiting(false);
    setRecorder(media);
    const limit = setTimeout(() => media.stop(), MAX_RECORDING_MS);
    await ended.finally(() => clearTimeout(limit));
    return new Blob(pieces, { type: media.mimeType });
  };

  const start = async () => {
    reset();
    const controller = new AbortController();
    const { signal } = controller;
    attempt.current = controller;
    setWaiting(true);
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
      reset(text ? "dictated" : "dictationEmpty");
      if (text) onText(text);
    } catch (error) {
      if (attempt.current === controller) {
        const next = microphone
          ? failureOf(error, "dictationRefused", "dictationFailed")
          : microphoneFailure(error);
        // Also when the server never finishes. A refusal or no microphone is no error.
        if (next === "dictationFailed") captureMessage("Dictation failed");
        reset(next);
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
    waiting,
    stream: recorder?.stream,
    transcribing,
    result,
    dismissResult: () => setResult(undefined),
    /** Discards what is recorded. */
    cancel: () => reset(),
    /** Starts a recording or finishes it. While the browser waits, it asks again. */
    toggle: () => {
      if (recorder) release();
      else if (!transcribing) start();
    },
    release,
  };
}
