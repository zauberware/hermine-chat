import { keyFor, readJson, storage, type AgentAddress } from "./utils/storage";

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
type StoredConversation = { id: string; token?: string };

const write = (agent: AgentAddress, entry: Partial<StoredConversation>) =>
  storage.setItem(keyFor(NAME, agent), JSON.stringify(entry));

// Another tab can replace the entry of a conversation that is still open here.
const usedTokens = new Map<string, string>();

export const getOwnershipToken = (id: string): string | undefined =>
  usedTokens.get(id) ?? readJson(TOKENS_V1)?.[id];

const ownEntry = (agent: AgentAddress): Partial<StoredConversation> | null => {
  const own = readJson(keyFor(NAME, agent));
  if (own?.token) usedTokens.set(own.id, own.token);
  return own;
};

/** Not set for one of version 1 before it was loaded: it can be with another agent. */
export const ownConversationId = (agent: AgentAddress) => ownEntry(agent)?.id;

/** The id of the conversation with this agent. More than one only from version 1, and maybe with another agent. */
export const storedConversations = (agent: AgentAddress): string[] => {
  const own = ownEntry(agent);
  if (own) return own.id ? [own.id] : [];
  const ids: unknown = readJson(IDS_V1);
  return Array.isArray(ids) ? ids : [];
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

/** For one of version 1. Another tab can have stored a newer one in the meantime. */
export const adoptConversation = (agent: AgentAddress, id: string) => {
  if (!ownEntry(agent)) storeConversation(agent, id);
};

/** Also what version 1 has stored of it. Not before the server has deleted it. */
export const forgetDeletedConversation = (agent: AgentAddress, id: string) => {
  // Another tab can have started the next one.
  if (storedConversations(agent).includes(id)) write(agent, {});
  usedTokens.delete(id);
  const ids: unknown = readJson(IDS_V1);
  if (Array.isArray(ids) && ids.includes(id)) {
    storage.setItem(IDS_V1, JSON.stringify(ids.filter((other) => other !== id)));
  }
  const tokens = readJson(TOKENS_V1);
  if (tokens?.[id]) {
    delete tokens[id];
    storage.setItem(TOKENS_V1, JSON.stringify(tokens));
  }
};
