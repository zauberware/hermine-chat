import { language } from "../translations";
import { createFetchConfig } from "../utils";
import { captureMessage, reported } from "../utils/errorReporting";
import { storage } from "../utils/storage";

export interface ITheme {
  ai_icon?: string;
  logo?: string;
  logo_small?: string;
  logo_is_square?: boolean;
  backgroundColor?: string;
  primary_900?: string;
  primary_800?: string;
  primary_700?: string;
  primary_600?: string;
  primary_500?: string;
  primary_400?: string;
  primary_300?: string;
  primary_200?: string;
  primary_100?: string;
  primary_50?: string;
  name?: string;
}

export interface IMessage {
  id: string;
  message_type: string;
  result: string;
  is_finished: boolean;
  has_errors: boolean;
  /** Why the answer failed, if there is something to tell. A limit is no matter of minutes. */
  error_reason?: "limit" | "busy" | null;
  /** What the visitor thinks of the answer, and why. */
  feedback_sentiment?: Sentiment | null;
  feedback?: string | null;
  /** Of what was said in a call, and of the call itself. */
  voice_session_id?: string | null;
  /** Of a question: what was done for the answer, by id. The server does not keep them. */
  steps?: Map<string, IStep>;
}

export interface IStep {
  id: string;
  state: "running" | "done";
  /** In the language of the widget. Several steps can have the same one. */
  label: string;
}

export type Sentiment = "positive" | "negative";

export interface IFeedback {
  sentiment: Sentiment;
  /** Takes the rating back, with its comment. */
  toggle?: "1";
  comment?: string;
  /** Lets the people of the account read the whole conversation. Without this key the server does so too. */
  share_conversation?: boolean;
}

export interface IConversation {
  messages: IMessage[];
  prompts: (string | null)[];
  conversationId: string;
  /** Markdown, the server has a default for agents without one. */
  privacyDisclaimer: string;
  inputPlaceholderDe?: string;
  inputPlaceholderEn?: string;
  imageUrl?: string | null;
  agentName?: string;
  subtitle?: string | null;
  /** What the agent allows. */
  voice?: { call: boolean; dictation: boolean; readAloud: boolean };
  ownershipToken?: string;
}

const DEFAULT_BASE_URL = "https://hermine.ai";

/** Somebody at this internet address asks too often. */
export class TooManyRequests extends Error {}

/** A spending or request limit refuses the next answer. */
export class LimitReached extends Error {}

/** The server has no room for one more, for example no free line for a call. */
export class Busy extends Error {}

/** The server will not do this, also not when it is asked again. */
export class Refused extends Error {}

/** What to tell the visitor. */
export const failureOf = <T extends string>(error: unknown, refused: T, failed: T) => {
  if (error instanceof Refused || error instanceof LimitReached) return refused;
  return error instanceof TooManyRequests ? "tooManyRequests" : failed;
};

/** Throws while the server cannot or may not do its work. Any other answer is for the caller. */
const request = async (url: string, init?: RequestInit) => {
  const response = await reported(fetch(url, init));
  if (response.status === 429) throw new TooManyRequests();
  if (response.status === 402) throw new LimitReached();
  if (response.status === 503) throw new Busy();
  if (response.status >= 500) throw new Error(`HTTP ${response.status}`);
  return response;
};

const readJson = (response: Response) =>
  reported(response.json(), "Could not read the response as JSON");

const CONVERSATION_KEY = "hermine_conversation_ids";
// GDPR ownership tokens (map conversationId -> signed token). The token is
// issued by the backend and authorizes export (Art. 15) and deletion
// (Art. 17) of the visitor's own conversation.
const TOKEN_KEY = "hermine_conversation_tokens";

const readConversationIds = (): string[] => {
  try {
    const ids = JSON.parse(storage.getItem(CONVERSATION_KEY) || "[]");
    return Array.isArray(ids) ? ids : [];
  } catch (e) {
    return [];
  }
};

const readTokenMap = (): Record<string, string> => {
  try {
    return JSON.parse(storage.getItem(TOKEN_KEY) || "{}");
  } catch (e) {
    return {};
  }
};

export const storeOwnershipToken = (conversationId: string, token?: string) => {
  if (!conversationId || !token) return;
  const tokens = readTokenMap();
  tokens[conversationId] = token;
  storage.setItem(TOKEN_KEY, JSON.stringify(tokens));
};

// Another tab can remove the token of a conversation that is still open here.
const usedTokens = new Map<string, string>();

export const getOwnershipToken = (conversationId?: string): string | undefined => {
  if (!conversationId) return undefined;
  const token = readTokenMap()[conversationId] ?? usedTokens.get(conversationId);
  if (token) usedTokens.set(conversationId, token);
  return token;
};

// Remove one conversation (and its token) from local storage, e.g. after the
// visitor permanently deleted it on the server.
export const removeLocalConversation = (conversationId: string) => {
  const ids = readConversationIds().filter((id) => id !== conversationId);
  storage.setItem(CONVERSATION_KEY, JSON.stringify(ids));
  usedTokens.delete(conversationId);
  const tokens = readTokenMap();
  delete tokens[conversationId];
  storage.setItem(TOKEN_KEY, JSON.stringify(tokens));
};

export const createConversation: (
  accountId: string,
  agentSlug: string,
  baseUrl?: string,
  fetchConfig?: RequestInit
) => Promise<string> = async (
  accountId,
  agentSlug,
  baseUrl = DEFAULT_BASE_URL,
  fetchConfig
) => {
  const url = `${baseUrl}/c/${accountId}/${agentSlug}/new`;
  const response = await request(url, {
    ...fetchConfig,
  });

  // A non-public agent redirects this request to the login page (HTML), which
  // used to crash the JSON parse and silently kill the widget. Fail loud.
  if (!response.ok) {
    console.error(
      `HermineChat: could not create a conversation (HTTP ${response.status}). ` +
        "Check that the agent is publicly accessible."
    );
    return undefined as unknown as string;
  }

  const jsonText = await readJson(response);
  storeOwnershipToken(jsonText.conversation_id, jsonText.ownership_token);
  storage.setItem(
    CONVERSATION_KEY,
    JSON.stringify([jsonText.conversation_id, ...readConversationIds()])
  );
  return jsonText.conversation_id as string;
};

// The backend serves an anonymous conversation only to its owner: every
// per-conversation call carries the ownership token stored on creation
// (X-Conversation-Token). Conversations without a stored token are sent as
// before; once the backend requires the token they no longer load and
// getConversation starts a fresh one.
const withConversationToken = (
  fetchConfig: RequestInit = {},
  conversationId?: string
): RequestInit => {
  const token = getOwnershipToken(conversationId);
  if (!token) return fetchConfig;
  return { ...fetchConfig, headers: withOwnershipToken(fetchConfig.headers, token) };
};

/** The id of the sent message, or undefined if the server did not take it. */
export const sendMessage = async (
  message: string,
  conversationId: string,
  baseUrl: string,
  fetchConfig: RequestInit
): Promise<string | undefined> => {
  const url = `${baseUrl}/conversations/${conversationId}/messages`;
  const response = await request(url, {
    ...withConversationToken(fetchConfig, conversationId),
    method: "POST",
    body: JSON.stringify({
      message: {
        result: message,
      },
    }),
  });
  if (!response.ok) {
    console.error(`HermineChat: the message was not sent (HTTP ${response.status}).`);
    return undefined;
  }
  return (await readJson(response)).id;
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

/** Resolves to false if the server refused it. */
const post = async (
  url: string,
  refused: string,
  conversationId: string,
  fetchConfig: RequestInit
): Promise<boolean> => {
  const response = await request(url, {
    ...withConversationToken(fetchConfig, conversationId),
    method: "POST",
  });
  if (!response.ok) {
    console.error(`HermineChat: ${refused} (HTTP ${response.status}).`);
  }
  return response.ok;
};

/** Ends the answer that is being written. What there is of it stays. */
export const stopAnswer = (
  conversationId: string,
  baseUrl: string,
  fetchConfig: RequestInit
) =>
  post(
    // The language of the note that the server adds to the answer.
    `${baseUrl}/chat/conversations/${conversationId}/stop?locale=${language()}`,
    "the answer was not stopped",
    conversationId,
    fetchConfig
  );

/** Lets the server write an answer again, in place of the one there is. */
export const regenerateAnswer = (
  messageId: string,
  conversationId: string,
  baseUrl: string,
  fetchConfig: RequestInit
) =>
  post(
    // Here the server wants the id of the message.
    `${baseUrl}/chat/conversations/${messageId}/rerun`,
    "the answer was not started again",
    conversationId,
    fetchConfig
  );

const getHeaders = (headers: any) => {
  let headerObj: any = {};
  const keys = headers.keys();
  let header = keys.next();
  while (header.value) {
    headerObj[header.value] = headers.get(header.value);
    header = keys.next();
  }
  return headerObj;
};

// Low-level load of a single conversation by id. Returns the parsed
// conversation on HTTP 200, or undefined on any non-200 (gone / not
// accessible). No side effects — the healing/creation logic lives in
// getConversation so this can be reused for both the requested id and a
// freshly created one without risking a create loop.
export const loadConversation = async (
  conversationId: string,
  baseUrl: string,
  fetchConfig: any
): Promise<IConversation | undefined> => {
  const url = `${baseUrl}/chat/conversations/${conversationId}`;
  const response = await request(url, {
    ...withConversationToken(fetchConfig, conversationId),
    cache: "no-cache",
  });
  if (response.status !== 200) return undefined;

  const conversation = (await readJson(response)) as IConversation;
  // Backend re-issues the GDPR ownership token on load so conversations
  // created before the token feature can also be exported/deleted.
  storeOwnershipToken(conversationId, conversation.ownershipToken);
  // Guarantee the returned object carries the id we loaded so callers can sync
  // their local state to it (important after healing a stale id).
  return { ...conversation, conversationId: conversation.conversationId || conversationId };
};

export const getConversation: (
  conversationId: string,
  baseUrl?: string,
  fetchConfig?: any
) => Promise<IConversation | undefined> = async (
  conversationId,
  baseUrl = DEFAULT_BASE_URL,
  fetchConfig
) => {
  const conversation = await loadConversation(conversationId, baseUrl, fetchConfig);
  if (conversation) return conversation;

  // The stored conversation is gone — deleted by the visitor, or expired /
  // anonymized by the retention crons — or otherwise no longer accessible.
  // Drop the dead id so we stop retrying it, then start a fresh conversation
  // and return it, so the widget self-heals instead of logging "Could not
  // fetch conversation" and spawning an orphan conversation on every retry.
  removeLocalConversation(conversationId);

  const headers = getHeaders(fetchConfig.headers);
  const newConversationId = await createConversation(
    headers["x-account-id"],
    headers["x-agent-slug"],
    baseUrl,
    fetchConfig
  );
  const replacement =
    newConversationId &&
    (await loadConversation(newConversationId, baseUrl, fetchConfig));
  if (replacement) return replacement;

  // Neither the stored conversation nor a new one, for example because the agent
  // is no longer public. Without the id: it points to the chat of one visitor.
  captureMessage("Could not load or recreate conversation");
  return undefined;
};

/** The conversation the visitor had last on this page, or a new one if there is none or on request. */
export const loadOrCreateConversation = async (
  accountId: string,
  agentSlug: string,
  baseUrl: string,
  fresh: boolean
): Promise<IConversation | undefined> => {
  const fetchConfig = createFetchConfig(agentSlug, accountId);
  const lastIds = readConversationIds();
  const id =
    (!fresh && lastIds[0]) ||
    (await createConversation(accountId, agentSlug, baseUrl, fetchConfig));
  if (!id) return undefined;
  // Not before there is a new one. As in version 1, it takes the place of all others.
  if (fresh) lastIds.forEach(removeLocalConversation);
  return getConversation(id, baseUrl, fetchConfig);
};

export const getTheme = async (
  agentSlug: string,
  accountId: string,
  baseUrl: string = DEFAULT_BASE_URL
): Promise<ITheme> => {
  const fetchConfig = createFetchConfig(agentSlug, accountId);
  const response = await request(`${baseUrl}/chat/account_theme`, fetchConfig);
  const json = await readJson(response);
  return json || {};
};

/** Resolves to the rating that the server has now, null for none. */
export const sendFeedback = async (
  messageId: string,
  conversationId: string,
  baseUrl: string,
  fetchConfig: RequestInit,
  feedback: IFeedback
): Promise<Sentiment | null> => {
  const url = `${baseUrl}/chat/conversations/${conversationId}/messages/${messageId}/feedback`;
  const response = await request(url, {
    ...withConversationToken(fetchConfig, conversationId),
    method: "POST",
    body: JSON.stringify({ message: feedback }),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await readJson(response)).feedback?.sentiment ?? null;
};

// fetchConfig.headers is a Headers instance (see createFetchConfig), so a
// plain object spread would silently drop all headers. Copy it properly.
const withOwnershipToken = (
  headers: HeadersInit | undefined,
  token: string
): Headers => {
  const merged = new Headers(headers);
  merged.set("X-Conversation-Token", token);
  return merged;
};

// GDPR Art. 15: download the visitor's own conversation data as JSON.
// Requires the ownership token stored for this conversation.
// "gone": the server does not know it, or its agent is no longer public.
export const exportConversation = async (
  conversationId: string,
  baseUrl: string = DEFAULT_BASE_URL,
  fetchConfig: RequestInit = {}
): Promise<"exported" | "gone" | undefined> => {
  const token = getOwnershipToken(conversationId);
  if (!token) {
    console.error("HermineChat: no ownership token stored for this conversation.");
    return undefined;
  }

  const response = await request(
    `${baseUrl}/chat/conversations/${conversationId}/export`,
    {
      ...fetchConfig,
      method: "GET",
      headers: withOwnershipToken(fetchConfig.headers, token),
    }
  );

  if (response.status === 404) return "gone";

  if (!response.ok) {
    console.error(`HermineChat: data export failed (HTTP ${response.status}).`);
    return undefined;
  }

  const blob = await reported(response.blob());
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `hermine-data-export-${conversationId}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  return "exported";
};

// GDPR Art. 17: permanently delete the visitor's own conversation on the
// server (messages, files, analysis data) and clean up local storage.
export const deleteConversationRemote = async (
  conversationId: string,
  baseUrl: string = DEFAULT_BASE_URL,
  fetchConfig: RequestInit = {}
): Promise<"deleted" | "gone" | undefined> => {
  const response = await request(`${baseUrl}/chat/conversations/${conversationId}`, {
    ...withConversationToken(fetchConfig, conversationId),
    method: "DELETE",
  });
  if (response.status === 404) return "gone";

  if (!response.ok) {
    console.error(`HermineChat: conversation deletion failed (HTTP ${response.status}).`);
    return undefined;
  }

  removeLocalConversation(conversationId);
  return "deleted";
};
