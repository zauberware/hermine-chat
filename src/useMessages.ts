import { useCallback, useEffect, useRef, useState } from "react";
import {
  loadConversation,
  sendMessage,
  stopAnswer,
  type IConversation,
  type IMessage,
} from "./api";
import type { WidgetSettings } from "./settings";
import { createFetchConfig } from "./utils";
import { subscribeChannel, type AnswerEvent } from "./utils/channels/conversation_channel";

/** Stands for the id of a question until the server has it. */
const SENDING = "sending";
/** The server saves this as the text of an answer until the answer is complete. */
const UNWRITTEN = "...";
/** How long to wait for the next piece of an answer before asking for it. */
const SILENCE_MS = 10_000;

const withoutPlaceholder = <M extends AnswerEvent>(message: M): M =>
  message.result === UNWRITTEN ? { ...message, result: "" } : message;

/** Events and requests overtake each other. An answer never gets shorter before its end. */
const newer = (known: IMessage | undefined, next: IMessage) =>
  known &&
  !next.is_finished &&
  (known.is_finished || known.result.length > next.result.length)
    ? known
    : next;

const adopt = (loaded: IMessage[], shown: IMessage[]) => [
  ...loaded.map((message) =>
    newer(
      shown.find(({ id }) => id === message.id),
      message.message_type === "ai" ? withoutPlaceholder(message) : message,
    ),
  ),
  // The server had not saved them yet when it answered.
  ...shown.filter(({ id }) => !loaded.some((message) => message.id === id)),
];

const withEvent = (shown: IMessage[], event: AnswerEvent): IMessage[] => {
  const next = withoutPlaceholder(event);
  if (shown.some(({ id }) => id === next.id)) {
    return shown.map((message) => {
      if (message.id !== next.id) return message;
      // After an error, the server starts the answer again.
      const again = !message.is_finished && !next.result;
      return newer(again ? undefined : message, { ...message, ...next });
    });
  }
  // Faster than the request for the saved conversation.
  const last = shown.at(-1);
  return last?.message_type === "user" && !last.is_finished
    ? [...shown, { message_type: "ai", has_errors: false, ...next }]
    : shown;
};

/** The messages of a conversation, with the answer that is being written. */
export function useMessages(
  { accountId, agentSlug, target }: WidgetSettings,
  { conversationId, messages: loaded }: IConversation,
) {
  const [messages, setMessages] = useState(() => adopt(loaded, []));
  const [stopping, setStopping] = useState(false);
  const [failure, setFailure] = useState<"sendFailed" | "stopFailed">();
  const sending = useRef<Promise<string | undefined>>(undefined);

  const last = messages.at(-1);
  const running = last !== undefined && !last.is_finished;

  const reload = useCallback(async () => {
    const conversation = await loadConversation(
      conversationId,
      target,
      createFetchConfig(agentSlug, accountId),
    ).catch(() => undefined);
    if (!conversation) return [];
    setMessages((shown) => adopt(conversation.messages, shown));
    return conversation.messages;
  }, [conversationId, target, agentSlug, accountId]);

  useEffect(
    () =>
      subscribeChannel(conversationId, target, {
        // For what was sent while nobody listened.
        connected: reload,
        received: (event) => setMessages((shown) => withEvent(shown, event)),
      }),
    [conversationId, target, reload],
  );

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(reload, SILENCE_MS);
    return () => clearInterval(timer);
  }, [running, messages, reload]);

  /** Resolves to false if the message could not be sent. */
  const send = async (text: string) => {
    setFailure(undefined);
    setMessages((shown) => [
      ...shown,
      {
        id: SENDING,
        message_type: "user",
        result: text,
        is_finished: false,
        has_errors: false,
      },
    ]);
    sending.current = sendMessage(
      text,
      conversationId,
      target,
      createFetchConfig(agentSlug, accountId),
    )
      .catch(() => undefined)
      .then(async (sentId) => {
        if (sentId) return sentId;
        // Maybe only the answer to the request was lost, not the message.
        const saved = (await reload()).filter(
          ({ id }) => !messages.some((message) => message.id === id),
        );
        return saved.find(({ result }) => result === text)?.id;
      });
    const sentId = await sending.current;
    setMessages((shown) =>
      sentId && !shown.some(({ id }) => id === sentId)
        ? shown.map((message) =>
            message.id === SENDING ? { ...message, id: sentId } : message,
          )
        : shown.filter(({ id }) => id !== SENDING),
    );
    if (!sentId) setFailure("sendFailed");
    reload();
    return sentId !== undefined;
  };

  const stop = async () => {
    setFailure(undefined);
    setStopping(true);
    // Until the server has the question, there is nothing to stop.
    if (last?.id !== SENDING || (await sending.current)) {
      const stopped = await stopAnswer(
        conversationId,
        target,
        createFetchConfig(agentSlug, accountId),
      ).catch(() => false);
      if (!stopped) setFailure("stopFailed");
      await reload();
    }
    setStopping(false);
  };

  return {
    messages,
    running,
    stopping,
    // An answer that ended on its own needs no stop any more.
    failure: failure === "stopFailed" && !running ? undefined : failure,
    send,
    stop,
  };
}
