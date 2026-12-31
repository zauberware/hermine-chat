import type { IMessage } from "../../api";
import consumer from "../consumer";

/** What the server sends while it writes an answer. `result` is the whole text so far. */
export type AnswerEvent = {
  id: string;
  result: string;
  is_finished: boolean;
  /** Only when the server has saved the answer. */
  has_errors?: boolean;
  error_reason?: IMessage["error_reason"];
};

/** Listens to a conversation until the returned function is called. */
export const subscribeChannel = (
  conversationId: string,
  baseUrl: string,
  callbacks: {
    /** Also after every lost connection. */
    connected: () => void;
    received: (event: AnswerEvent) => void;
  },
) => {
  const cable = consumer(baseUrl);
  let left = false;
  cable.subscriptions.create(
    {
      channel: "ChatbotChannel",
      conversation_id: conversationId,
    },
    {
      ...callbacks,
      connected: () => (left ? cable.disconnect() : callbacks.connected()),
    },
  );
  return () => {
    // Only closes a connection that is there. One that is still on its way is closed above.
    left = true;
    cable.disconnect();
  };
};
