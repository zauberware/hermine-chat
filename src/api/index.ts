import { language } from "../translations";
import { createFetchConfig } from "../utils";
import { captureMessage, reported } from "../utils/errorReporting";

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
}

export interface IConversation {
  messages: IMessage[];
  prompts: (string | null)[];
  conversationId: string;
  inputPlaceholderDe?: string;
  inputPlaceholderEn?: string;
  imageUrl?: string | null;
  agentName?: string;
  subtitle?: string | null;
  voice?: { call: boolean };
  ownershipToken?: string;
}

const DEFAULT_BASE_URL = "https://hermine.ai";

const request = (url: string, init?: RequestInit) =>
  reported(fetch(url, init));

const readJson = (response: Response) =>
  reported(response.json(), "Could not read the response as JSON");

const CONVERSATION_KEY = "hermine_conversation_ids";
// GDPR ownership tokens (map conversationId -> signed token). The token is
// issued by the backend and authorizes export (Art. 15) and deletion
// (Art. 17) of the visitor's own conversation.
const TOKEN_KEY = "hermine_conversation_tokens";

const memory = new Map<string, string>();
/** Browsers can refuse the storage or a write. Then the chat lasts as long as the page. */
const storage = {
  getItem: (key: string) => {
    try {
      return memory.get(key) ?? localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  },
  setItem: (key: string, value: string) => {
    try {
      localStorage.setItem(key, value);
      memory.delete(key);
    } catch (e) {
      memory.set(key, value);
    }
  },
};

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

export const getOwnershipToken = (conversationId?: string): string | undefined =>
  conversationId ? readTokenMap()[conversationId] : undefined;

// Remove one conversation (and its token) from local storage, e.g. after the
// visitor permanently deleted it on the server.
export const removeLocalConversation = (conversationId: string) => {
  const ids = readConversationIds().filter((id) => id !== conversationId);
  storage.setItem(CONVERSATION_KEY, JSON.stringify(ids));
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
  baseUrl: string = DEFAULT_BASE_URL,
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

/** Ends the answer that is being written. What there is of it stays. */
export const stopAnswer = async (
  conversationId: string,
  baseUrl: string,
  fetchConfig: RequestInit
): Promise<boolean> => {
  // The language of the note that the server adds to the answer.
  const url = `${baseUrl}/chat/conversations/${conversationId}/stop?locale=${language()}`;
  const response = await request(url, {
    ...withConversationToken(fetchConfig, conversationId),
    method: "POST",
  });
  if (!response.ok) {
    console.error(`HermineChat: the answer was not stopped (HTTP ${response.status}).`);
  }
  return response.ok;
};

export const retry = async (
  messageId: any,
  baseUrl: string = DEFAULT_BASE_URL,
  fetchConfig: RequestInit,
  conversationId?: string
) => {
  const url = `${baseUrl}/chat/conversations/${messageId}/rerun`;
  const response = await request(url, {
    ...withConversationToken(fetchConfig, conversationId),
  });
  return response.text;
};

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

export const submitMessageFeedback = async (
  conversationId: string,
  messageId: string,
  feedback: string,
  agentSlug: string,
  accountId: string,
  baseUrl: string = DEFAULT_BASE_URL
): Promise<any> => {
  const fetchConfig = createFetchConfig(agentSlug, accountId);

  const response = await request(
    `${baseUrl}/chat/conversations/${conversationId}/messages/${messageId}/feedback`,
    {
      ...withConversationToken(fetchConfig, conversationId),
      method: "POST",
      body: JSON.stringify({
        message: {
          feedback: feedback,
        },
      }),
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to submit feedback: ${response.statusText}`);
  }

  return readJson(response);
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
export const exportConversation = async (
  conversationId: string,
  baseUrl: string = DEFAULT_BASE_URL,
  fetchConfig: RequestInit = {}
): Promise<boolean> => {
  const token = getOwnershipToken(conversationId);
  if (!token) {
    console.error("HermineChat: no ownership token stored for this conversation.");
    return false;
  }

  const response = await request(
    `${baseUrl}/chat/conversations/${conversationId}/export`,
    {
      ...fetchConfig,
      method: "GET",
      headers: withOwnershipToken(fetchConfig.headers, token),
    }
  );

  if (!response.ok) {
    console.error(`HermineChat: data export failed (HTTP ${response.status}).`);
    return false;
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
  return true;
};

// GDPR Art. 17: permanently delete the visitor's own conversation on the
// server (messages, files, analysis data) and clean up local storage.
export const deleteConversationRemote = async (
  conversationId: string,
  baseUrl: string = DEFAULT_BASE_URL,
  fetchConfig: RequestInit = {}
): Promise<boolean> => {
  const token = getOwnershipToken(conversationId);
  if (!token) {
    console.error("HermineChat: no ownership token stored for this conversation.");
    return false;
  }

  const response = await request(`${baseUrl}/chat/conversations/${conversationId}`, {
    ...fetchConfig,
    method: "DELETE",
    headers: withOwnershipToken(fetchConfig.headers, token),
  });

  if (!response.ok) {
    console.error(`HermineChat: conversation deletion failed (HTTP ${response.status}).`);
    return false;
  }

  removeLocalConversation(conversationId);
  return true;
};
