import { keyFor, storage, type AgentAddress } from "./utils/storage";

/** The entry of an agent. Empty after its conversation is gone. */
const NAME = "hermine_chat_conversation";
// Version 1 has one list for the whole website, of ids and of tokens by id. It does not say
// which agent a conversation belongs to. Read only, the page can go back to version 1.
const IDS_V1 = "hermine_conversation_ids";
const TOKENS_V1 = "hermine_conversation_tokens";

/**
 * A conversation of the visitor. The token proves that it is theirs: it authorizes the
 * export (GDPR Art. 15) and the deletion (Art. 17). The server sends it only once.
 */
export type StoredConversation = { id: string; token?: string };

const read = (key: string): any => {
  try {
    return JSON.parse(storage.getItem(key) ?? "null");
  } catch {
    return null;
  }
};

const write = (agent: AgentAddress, entry: Partial<StoredConversation>) =>
  storage.setItem(keyFor(NAME, agent), JSON.stringify(entry));

// Another tab can replace the entry of a conversation that is still open here.
const usedTokens = new Map<string, string>();

export const getOwnershipToken = (id: string): string | undefined =>
  usedTokens.get(id) ?? read(TOKENS_V1)?.[id];

/** The conversation with this agent. More than one only from version 1, and maybe with another agent. */
export const storedConversations = (agent: AgentAddress): StoredConversation[] => {
  const own: StoredConversation | null = read(keyFor(NAME, agent));
  if (own?.token) usedTokens.set(own.id, own.token);
  if (own) return own.id ? [own] : [];
  const ids: unknown = read(IDS_V1);
  return Array.isArray(ids) ? ids.map((id) => ({ id })) : [];
};

/** Takes the place of the last one. */
export const storeConversation = (
  agent: AgentAddress,
  id: string,
  token = getOwnershipToken(id),
) => {
  if (token) usedTokens.set(id, token);
  write(agent, { id, token });
};

/** For a conversation the server does not have for this agent any more. */
export const forgetConversation = (agent: AgentAddress, id: string) => {
  // Another tab can have started the next one.
  if (storedConversations(agent).some((stored) => stored.id === id)) write(agent, {});
};

/** Also what version 1 has stored of it. Not before the server has deleted it. */
export const forgetDeletedConversation = (agent: AgentAddress, id: string) => {
  forgetConversation(agent, id);
  usedTokens.delete(id);
  const ids: unknown = read(IDS_V1);
  if (Array.isArray(ids) && ids.includes(id)) {
    storage.setItem(IDS_V1, JSON.stringify(ids.filter((other) => other !== id)));
  }
  const tokens = read(TOKENS_V1);
  if (tokens?.[id]) {
    delete tokens[id];
    storage.setItem(TOKENS_V1, JSON.stringify(tokens));
  }
};
