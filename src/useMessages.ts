import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  LimitReached,
  loadConversation,
  regenerateAnswer,
  sendFeedback,
  sendMessage,
  stopAnswer,
  TooManyRequests,
  type IConversation,
  type IFeedback,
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

type Failure =
  | "sendFailed"
  | "stopFailed"
  | "regenerateFailed"
  | "answerLimit"
  | "tooManyRequests"
  | "unreachable";

/** For a request that got no answer, or none that says more. */
const outage = (error: unknown): Failure =>
  error instanceof TooManyRequests
    ? "tooManyRequests"
    : error instanceof LimitReached
      ? "answerLimit"
      : "unreachable";

/** The messages of a conversation, with the answer that is being written. */
export function useMessages(
  { accountId, agentSlug, target }: WidgetSettings,
  { conversationId, messages: loaded }: IConversation,
) {
  const [messages, setMessages] = useState(() => adopt(loaded, []));
  const [stopping, setStopping] = useState(false);
  const [failure, setFailure] = useState<Failure>();
  /** A request for an answer that is on its way. Resolves to nothing if it failed. */
  const sending = useRef<Promise<unknown>>(undefined);
  /** Odd while the server is asked to write an answer again. */
  const rewrites = useRef(0);

  const last = messages.at(-1);
  const running = last !== undefined && !last.is_finished;

  const server = useMemo(
    () =>
      [conversationId, target, createFetchConfig(agentSlug, accountId)] as const,
    [conversationId, target, agentSlug, accountId],
  );

  const reload = useCallback(async () => {
    const before = rewrites.current;
    const conversation = await loadConversation(...server).catch(
      () => undefined,
    );
    if (!conversation) return [];
    // Otherwise it may still have the answer that is written again.
    if (before % 2 === 0 && before === rewrites.current) {
      setMessages((shown) => adopt(conversation.messages, shown));
    }
    return conversation.messages;
  }, [server]);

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

  /** Asks for an answer. Resolves to nothing if that failed. */
  const ask = async <T>(
    request: Promise<T | undefined>,
    refused: Failure,
    /** Maybe only the answer to the request was lost. */
    recover: () => Promise<T | undefined>,
  ) => {
    let reason = refused;
    setFailure(undefined);
    sending.current = request
      .catch((error: unknown) => {
        reason = outage(error);
        return undefined;
      })
      .then((result) => result || recover());
    const result = (await sending.current) as T | undefined;
    sending.current = undefined;
    if (!result) setFailure(reason);
    return result;
  };

  /** Resolves to false if the message could not be sent. */
  const send = async (text: string) => {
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
    const sentId = await ask(
      sendMessage(text, ...server),
      "sendFailed",
      async () =>
        (await reload()).find(
          ({ id, result }) =>
            result === text && !messages.some((message) => message.id === id),
        )?.id,
    );
    setMessages((shown) =>
      sentId && !shown.some(({ id }) => id === sentId)
        ? shown.map((message) =>
            message.id === SENDING ? { ...message, id: sentId } : message,
          )
        : shown.filter(({ id }) => id !== SENDING),
    );
    reload();
    return sentId !== undefined;
  };

  const stop = async () => {
    setFailure(undefined);
    setStopping(true);
    // Until the server has the request, there is nothing to stop.
    if (!sending.current || (await sending.current)) {
      const stopped = await stopAnswer(...server).catch(() => false);
      if (!stopped) setFailure("stopFailed");
      await reload();
    }
    setStopping(false);
  };

  const change = (id: string, update: (shown: IMessage) => IMessage) =>
    setMessages((shown) =>
      shown.map((message) => (message.id === id ? update(message) : message)),
    );

  const regenerate = async (answer: IMessage) => {
    rewrites.current++;
    change(answer.id, () => ({
      ...answer,
      result: "",
      is_finished: false,
      has_errors: false,
      // They were for the last one.
      feedback_sentiment: null,
      feedback: null,
    }));
    await ask(
      regenerateAnswer(answer.id, ...server).finally(() => rewrites.current++),
      "regenerateFailed",
      async () => {
        const saved = (await reload()).find(({ id }) => id === answer.id);
        if (!saved) change(answer.id, () => answer);
        return saved?.is_finished === false;
      },
    );
  };

  /** Resolves to false if the feedback could not be saved. */
  const rate = async (answer: IMessage, feedback: IFeedback) => {
    const before = rewrites.current;
    const sentiment = await sendFeedback(answer.id, ...server, feedback).catch(
      () => undefined,
    );
    if (sentiment === undefined) return false;
    // By now, there may be another answer.
    if (before !== rewrites.current) return true;
    change(answer.id, (message) => ({
      ...message,
      feedback_sentiment: sentiment,
      feedback: sentiment && (feedback.comment ?? message.feedback),
    }));
    return true;
  };

  return {
    messages,
    running,
    stopping,
    // An answer that ended on its own needs no stop any more.
    failure: failure === "stopFailed" && !running ? undefined : failure,
    send,
    stop,
    regenerate,
    rate,
  };
}
