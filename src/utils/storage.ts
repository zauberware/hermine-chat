/** One website can have several agents, also of several accounts. */
export type AgentAddress = { accountId: string; agentSlug: string };

/** The key of what is stored for one agent. */
export const keyFor = (name: string, { accountId, agentSlug }: AgentAddress) =>
  `${name}:${accountId}/${agentSlug}`;

const memory = new Map<string, string>();
/** Browsers can refuse the storage or a write. Then the chat lasts as long as the page. */
export const storage = {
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
  removeItem: (key: string) => {
    memory.delete(key);
    try {
      localStorage.removeItem(key);
    } catch (e) {
      // Then there is nothing in it either.
    }
  },
};

/** Null for nothing, and for what cannot be read. */
export const readJson = (key: string): any => {
  try {
    return JSON.parse(storage.getItem(key) ?? "null");
  } catch {
    return null;
  }
};
