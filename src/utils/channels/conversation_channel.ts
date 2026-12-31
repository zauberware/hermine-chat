import consumer from "../consumer";

const DEFAULT_BASE_URL = "https://hermine.ai";

/** What the server sends while it writes an answer. `result` is the whole text so far. */
export type AnswerEvent = {
  id: string;
  result: string;
  is_finished: boolean;
};

/** Listens to a conversation until the returned function is called. */
export const subscribeChannel = (
  conversationId: string,
  baseUrl: string = DEFAULT_BASE_URL,
  callbacks: {
    /** Also after every lost connection. */
    connected: () => void;
    received: (event: AnswerEvent) => void;
  },
) => {
  const cable = consumer(baseUrl);
  cable.subscriptions.create(
    {
      channel: "ChatbotChannel",
      conversation_id: conversationId,
    },
    callbacks,
  );
  return () => cable.disconnect();
};
