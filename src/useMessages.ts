import { useCallback, useEffect, useRef, useState } from "react";
import {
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
  | "tooManyRequests"
  | "unreachable";

/** For a request that got no answer, or none that says more. */
const outage = (error: unknown): Failure =>
  error instanceof TooManyRequests ? "tooManyRequests" : "unreachable";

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
    let reason: Failure = "sendFailed";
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
    const sent = sendMessage(
      text,
      conversationId,
      target,
      createFetchConfig(agentSlug, accountId),
    )
      .catch((error: unknown) => {
        reason = outage(error);
        return undefined;
      })
      .then(async (sentId) => {
        if (sentId) return sentId;
        // Maybe only the answer to the request was lost, not the message.
        const saved = (await reload()).filter(
          ({ id }) => !messages.some((message) => message.id === id),
        );
        return saved.find(({ result }) => result === text)?.id;
      });
    sending.current = sent;
    const sentId = await sent;
    sending.current = undefined;
    setMessages((shown) =>
      sentId && !shown.some(({ id }) => id === sentId)
        ? shown.map((message) =>
            message.id === SENDING ? { ...message, id: sentId } : message,
          )
        : shown.filter(({ id }) => id !== SENDING),
    );
    if (!sentId) setFailure(reason);
    reload();
    return sentId !== undefined;
  };

  const stop = async () => {
    setFailure(undefined);
    setStopping(true);
    // Until the server has the request, there is nothing to stop.
    if (!sending.current || (await sending.current)) {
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

  const regenerate = async (answer: IMessage) => {
    const replace = (known: (shown: IMessage) => boolean, next: IMessage) =>
      setMessages((shown) =>
        shown.map((message) =>
          message.id === answer.id && known(message) ? next : message,
        ),
      );
    /** Not what has arrived of the new answer. */
    const clear = () =>
      replace(
        ({ is_finished, result }) => is_finished && result === answer.result,
        { ...answer, result: "", is_finished: false, has_errors: false },
      );
    setFailure(undefined);
    clear();
    let reason: Failure = "regenerateFailed";
    sending.current = regenerateAnswer(
      answer.id,
      conversationId,
      target,
      createFetchConfig(agentSlug, accountId),
    )
      .catch((error: unknown) => {
        reason = outage(error);
        return false;
      })
      .then(async (ok) => {
        if (ok) return true;
        const saved = (await reload()).find(({ id }) => id === answer.id);
        if (!saved) replace(() => true, answer);
        // Maybe only the answer to the request was lost.
        return saved?.is_finished === false;
      });
    const started = await sending.current;
    sending.current = undefined;
    // The last answer may have been loaded once more in the meantime.
    if (started) clear();
    else setFailure(reason);
  };

  /** Resolves to false if the feedback could not be saved. */
  const rate = async (answer: IMessage, feedback: IFeedback) => {
    const sentiment = await sendFeedback(
      answer.id,
      conversationId,
      target,
      createFetchConfig(agentSlug, accountId),
      feedback,
    ).catch(() => undefined);
    if (sentiment === undefined) return false;
    setMessages((shown) =>
      shown.map((message) =>
        message.id === answer.id
          ? {
              ...message,
              feedback_sentiment: sentiment,
              feedback: sentiment && (feedback.comment ?? message.feedback),
            }
          : message,
      ),
    );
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
