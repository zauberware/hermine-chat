import type { WidgetSettings } from "../settings";
import {
  adoptConversation,
  forgetDeletedConversation,
  getOwnershipToken,
  storeConversation,
  storedConversations,
} from "../storedConversation";
import { createFetchConfig } from "../utils";
import { captureMessage, reported } from "../utils/errorReporting";

export interface IMessage {
  id: string;
  message_type: string;
  result: string;
  is_finished: boolean;
  has_errors: boolean;
  /**
   * Why the answer failed, if there is something to tell. A limit is no matter of minutes.
   * Without `has_errors`, this is the old answer: writing it again has failed.
   */
  error_reason?: "limit" | "busy" | "failed" | null;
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

/** What everybody may know about the agent. */
export interface IAgent {
  agentName?: string;
  subtitle?: string | null;
  /** Markdown. */
  welcomeMessage?: string | null;
  imageUrl?: string | null;
  prompts?: (string | null)[];
  /** Of the account. Not set if it has no design of its own. */
  actionColor?: string | null;
  logoUrl?: string | null;
  logoDarkUrl?: string | null;
  inputPlaceholderDe?: string | null;
  inputPlaceholderEn?: string | null;
  /** Markdown. The server has a default for agents without one, empty means there is nothing to agree to. */
  privacyDisclaimer: string;
}

export interface IConversation {
  conversationId: string;
  messages: IMessage[];
  /** What the agent allows. */
  voice?: { call: boolean; dictation: boolean; readAloud: boolean };
}

/** Somebody at this internet address asks too often. */
export class TooManyRequests extends Error {}

/** A spending or request limit refuses the next answer. */
export class LimitReached extends Error {}

/** The server has no room for one more, for example no free line for a call. */
export class Busy extends Error {}

/** Throws while the server cannot or may not do its work. Any other answer is for the caller. */
export const request = async (url: string, init?: RequestInit) => {
  const response = await reported(fetch(url, init));
  if (response.status === 429) throw new TooManyRequests();
  if (response.status === 402) throw new LimitReached();
  if (response.status === 503) throw new Busy();
  if (response.status >= 500) throw new Error(`HTTP ${response.status}`);
  return response;
};

export const readJson = (response: Response) =>
  reported(response.json(), "Could not read the response as JSON");

/** Only reads. Before the consent, the server must not store a conversation. */
export const loadAgent = async ({
  accountId,
  agentSlug,
  target,
}: WidgetSettings): Promise<IAgent | undefined> => {
  const response = await request(
    `${target}/chat/agent`,
    createFetchConfig(agentSlug, accountId)
  );
  const agent: IAgent | undefined = response.ok ? await readJson(response) : undefined;
  // Without the notice, nobody knows whether there is something to agree to.
  if (typeof agent?.privacyDisclaimer === "string") return agent;
  console.error(
    `HermineChat: could not load the agent (HTTP ${response.status}). ` +
      "Check that it is publicly accessible."
  );
  captureMessage("Could not load the agent");
  return undefined;
};

/** Resolves to nothing if the server refused it. */
export const createConversation = async (
  settings: WidgetSettings
): Promise<string | undefined> => {
  const { accountId, agentSlug, target } = settings;
  const url = `${target}/c/${accountId}/${agentSlug}/new`;
  const response = await request(url, createFetchConfig(agentSlug, accountId));

  // A non-public agent redirects this request to the login page (HTML), which
  // used to crash the JSON parse and silently kill the widget. Fail loud.
  if (!response.ok) {
    console.error(
      `HermineChat: could not create a conversation (HTTP ${response.status}). ` +
        "Check that the agent is publicly accessible."
    );
    return undefined;
  }

  const { conversation_id, ownership_token } = await readJson(response);
  storeConversation(settings, conversation_id, ownership_token);
  return conversation_id;
};

// The backend serves an anonymous conversation only to its owner: every
// per-conversation call carries the ownership token stored on creation
// (X-Conversation-Token). It never sends the token again. Without a stored one
// the conversation does not load, and the visitor gets a new one.
export const withConversationToken = (
  fetchConfig: RequestInit,
  conversationId: string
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
    `${baseUrl}/chat/conversations/${conversationId}/stop`,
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

/** Resolves to nothing if the server does not have it, or not for this visitor and agent. */
export const loadConversation = async (
  conversationId: string,
  baseUrl: string,
  fetchConfig: RequestInit
): Promise<IConversation | undefined> => {
  const url = `${baseUrl}/chat/conversations/${conversationId}`;
  const response = await request(url, {
    ...withConversationToken(fetchConfig, conversationId),
    cache: "no-cache",
  });
  if (response.status !== 200) return undefined;
  return { ...(await readJson(response)), conversationId };
};

/** Only for the first loading. Later on, a chat without messages would lose those on the screen. */
const withMessages = (conversation: IConversation): IConversation => ({
  ...conversation,
  messages: conversation.messages ?? [],
});

/** The conversation the visitor had last with this agent, or a new one if there is none. */
export const loadOrCreateConversation = async (
  settings: WidgetSettings,
  /** The ids of those the visitor does not want any more. */
  left: string[],
  /** Whether the visitor still agrees to the privacy notice. */
  isAccepted: () => boolean
): Promise<IConversation | undefined> => {
  const { accountId, agentSlug, target } = settings;
  const fetchConfig = createFetchConfig(agentSlug, accountId);
  // Can be gone: deleted by the visitor, or by the server after its time.
  // Of version 1, it can also be one with another agent of the website.
  const done = new Set(left);
  // Reads the storage again each time: another tab can have started the next one.
  const nextId = () => storedConversations(settings).find((id) => !done.has(id));
  for (let id = nextId(); id && isAccepted(); id = nextId()) {
    done.add(id);
    const conversation = await loadConversation(id, target, fetchConfig);
    if (!conversation) continue;
    adoptConversation(settings, id);
    return withMessages(conversation);
  }

  if (!isAccepted()) return undefined;
  const id = await createConversation(settings);
  if (!isAccepted()) return undefined;
  const conversation = id && (await loadConversation(id, target, fetchConfig));
  if (conversation) return withMessages(conversation);
  // For example because the agent is no longer public. Without the id: it points
  // to the chat of one visitor.
  captureMessage("Could not load or recreate conversation");
  return undefined;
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
  { accountId, agentSlug, target }: WidgetSettings
): Promise<"exported" | "gone" | undefined> => {
  const token = getOwnershipToken(conversationId);
  if (!token) {
    console.error("HermineChat: no ownership token stored for this conversation.");
    return undefined;
  }

  const fetchConfig = createFetchConfig(agentSlug, accountId);
  const response = await request(
    `${target}/chat/conversations/${conversationId}/export`,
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
// server (messages, files, analysis data) and forget it in the browser.
export const deleteConversationRemote = async (
  conversationId: string,
  settings: WidgetSettings
): Promise<"deleted" | "gone" | undefined> => {
  const { accountId, agentSlug, target } = settings;
  const response = await request(`${target}/chat/conversations/${conversationId}`, {
    ...withConversationToken(createFetchConfig(agentSlug, accountId), conversationId),
    method: "DELETE",
  });
  // Keeps the token: the agent can be public again, or the conversation be with another one.
  if (response.status === 404) return "gone";

  if (!response.ok) {
    console.error(`HermineChat: conversation deletion failed (HTTP ${response.status}).`);
    return undefined;
  }

  forgetDeletedConversation(settings, conversationId);
  return "deleted";
};
