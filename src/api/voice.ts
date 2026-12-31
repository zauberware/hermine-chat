import { language } from "../translations";
import { reported } from "../utils/errorReporting";
import {
  LimitReached,
  readJson,
  request,
  TooManyRequests,
  withConversationToken,
} from "./index";

/** The server will not do this, also not when it is asked again. */
export class Refused extends Error {}

/** What to tell the visitor. */
export const failureOf = <T extends string>(error: unknown, refused: T, failed: T) => {
  if (error instanceof Refused || error instanceof LimitReached) return refused;
  return error instanceof TooManyRequests ? "tooManyRequests" : failed;
};

/** How often in a row the server may not answer while the widget waits for a result. */
const MAX_FAILURES = 5;

/**
 * Asks every second for a result that takes a while. The server does not always say
 * that it has failed, so the caller gives up with the signal.
 */
const waitForResult = async <T>(
  ask: () => Promise<T | undefined>,
  signal: AbortSignal
): Promise<T> => {
  for (let failures = 0; ; ) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    try {
      signal.throwIfAborted();
      const result = await ask();
      if (result !== undefined) return result;
      failures = 0;
    } catch (error) {
      if (signal.aborted || ++failures === MAX_FAILURES) throw error;
    }
  }
};

/** Resolves to the text of a recording, empty if there was nothing to understand. */
export const transcribe = async (
  recording: Blob,
  conversationId: string,
  baseUrl: string,
  fetchConfig: RequestInit,
  signal: AbortSignal
): Promise<string> => {
  const url = `${baseUrl}/conversations/${conversationId}`;
  const init = { ...withConversationToken(fetchConfig, conversationId), signal };
  // The browser sets the one of the form.
  const headers = new Headers(init.headers);
  headers.delete("Content-Type");
  const body = new FormData();
  // The server recognizes the format by the ending.
  const ending = recording.type.includes("mp4") ? "mp4" : "webm";
  body.append("audio_file", recording, `recording.${ending}`);

  const started = await request(`${url}/generate_stt`, {
    ...init,
    method: "POST",
    headers,
    body,
  });
  if (!started.ok) throw new Refused();
  const { job_id } = await readJson(started);
  const { status, text } = await waitForResult(async () => {
    const response = await request(`${url}/stt_status?job_id=${job_id}`, init);
    const result = await readJson(response);
    return result.status === "processing" ? undefined : result;
  }, signal);
  // Its error is the one of the provider, nothing for the visitor.
  if (status !== "completed") throw new Error("The recording has no text");
  return text.trim();
};

/** Lets the server read an answer aloud. Resolves to the audio file. */
export const loadSpeech = async (
  messageId: string,
  conversationId: string,
  baseUrl: string,
  fetchConfig: RequestInit,
  signal: AbortSignal
): Promise<ArrayBuffer> => {
  const url = `${baseUrl}/conversations/${conversationId}/messages/${messageId}`;
  const init = { ...withConversationToken(fetchConfig, conversationId), signal };
  const isReady = async (response: Response) =>
    (await readJson(response)).status === "ready" || undefined;

  const started = await request(`${url}/generate_tts`, { ...init, method: "POST" });
  if (!started.ok) throw new Refused();
  if (!(await isReady(started))) {
    await waitForResult(
      async () => isReady(await request(`${url}/tts_status`, init)),
      signal
    );
  }
  const audio = await request(`${url}/tts_audio`, init);
  if (!audio.ok) throw new Error(`HTTP ${audio.status}`);
  return reported(audio.arrayBuffer());
};

/** Asks for a call. Resolves to its id and the servers that help the browser to get through. */
export const prepareCall = async (
  conversationId: string,
  baseUrl: string,
  fetchConfig: RequestInit,
  signal: AbortSignal
): Promise<{ id: string; ice_servers: RTCIceServer[] }> => {
  const response = await request(`${baseUrl}/conversations/${conversationId}/voice_session`, {
    ...withConversationToken(fetchConfig, conversationId),
    method: "POST",
    signal,
  });
  if (!response.ok) throw new Refused();
  return readJson(response);
};

/** Connects a prepared call. Takes the offer of the browser, resolves to the answer of the voice server. */
export const connectCall = async (
  callId: string,
  sdp: string,
  conversationId: string,
  baseUrl: string,
  fetchConfig: RequestInit,
  signal: AbortSignal
): Promise<string> => {
  const url = `${baseUrl}/conversations/${conversationId}/voice_session/${callId}/connect`;
  // The language the assistant speaks.
  const response = await request(`${url}?locale=${language()}`, {
    ...withConversationToken(fetchConfig, conversationId),
    method: "POST",
    body: JSON.stringify({ sdp }),
    signal,
  });
  if (!response.ok) throw new Refused();
  return (await readJson(response)).sdp;
};
