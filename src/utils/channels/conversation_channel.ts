import type { IMessage, IStep } from "../../api";
import { language } from "../../translations";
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

type StepEvent = IStep & { type: "step" };

/** Listens to a conversation until the returned function is called. */
export const subscribeChannel = (
  conversationId: string,
  baseUrl: string,
  callbacks: {
    /** Also after every lost connection. */
    connected: () => void;
    received: (event: AnswerEvent) => void;
    stepped: (step: IStep) => void;
  },
) => {
  const cable = consumer(baseUrl);
  let left = false;
  cable.subscriptions.create(
    {
      channel: "ChatbotChannel",
      conversation_id: conversationId,
      // Without it, the server sends no steps.
      step_locale: language(),
    },
    {
      received: (event: AnswerEvent | StepEvent) =>
        "type" in event ? callbacks.stepped(event) : callbacks.received(event),
      connected: () => (left ? cable.disconnect() : callbacks.connected()),
    },
  );
  return () => {
    // Only closes a connection that is there. One that is still on its way is closed above.
    left = true;
    cable.disconnect();
  };
};
