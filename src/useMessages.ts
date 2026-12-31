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

const adopt = (loaded: IMessage[], shown: IMessage[]) => [
  ...loaded.map((message) => {
    const running = message.result === UNWRITTEN && !message.is_finished && !message.has_errors;
    const known = shown.find(({ id }) => id === message.id);
    // Only the widget has the pieces that have arrived so far.
    return running && known && known.result !== UNWRITTEN
      ? known
      : { ...message, is_finished: !running };
  }),
  ...shown.filter(({ id }) => id === SENDING),
];

const withPiece = (shown: IMessage[], piece: AnswerEvent): IMessage[] => {
  if (shown.some(({ id }) => id === piece.id)) {
    return shown.map((message) =>
      message.id === piece.id && !message.is_finished
        ? { ...message, ...piece }
        : message,
    );
  }
  // Faster than the request for the saved conversation.
  const asked = shown.at(-1)?.message_type === "user" && !shown.at(-1)?.is_finished;
  return asked
    ? [...shown, { ...piece, message_type: "ai", has_errors: false }]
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
  /** Counts the requests, so that a late answer does not replace a newer one. */
  const requests = useRef({ last: 0, applied: 0 });

  const last = messages.at(-1);
  const running = last !== undefined && !last.is_finished;

  const reload = useCallback(async () => {
    const request = ++requests.current.last;
    const conversation = await loadConversation(
      conversationId,
      target,
      createFetchConfig(agentSlug, accountId),
    ).catch(() => undefined);
    if (!conversation || request <= requests.current.applied) return;
    requests.current.applied = request;
    setMessages((shown) => adopt(conversation.messages, shown));
  }, [conversationId, target, agentSlug, accountId]);

  useEffect(
    () =>
      subscribeChannel(conversationId, target, {
        // For what was sent while nobody listened.
        connected: reload,
        received: ({ id, result, is_finished }) => {
          // Sent for every change of the saved answer, also without a text.
          if (result !== UNWRITTEN) {
            setMessages((shown) => withPiece(shown, { id, result, is_finished }));
          }
          // Only the saved answer says whether it failed.
          if (is_finished) reload();
        },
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
    ).catch(() => undefined);
    const sentId = await sending.current;
    // What was requested before may not know the message yet.
    requests.current.applied = requests.current.last;
    setMessages((shown) =>
      sentId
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
