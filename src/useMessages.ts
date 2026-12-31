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
  type IStep,
} from "./api";
import type { WidgetSettings } from "./settings";
import { createFetchConfig } from "./utils";
import { hasFailed, REASONS } from "./components/Message";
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
  ...loaded.map((message) => {
    const known = shown.find(({ id }) => id === message.id);
    const next =
      message.message_type === "ai" ? withoutPlaceholder(message) : message;
    return newer(known, { ...known, ...next });
  }),
  // The server had not saved them yet when it answered.
  ...shown.filter(({ id }) => !loaded.some((message) => message.id === id)),
];

const lastQuestion = (messages: IMessage[]) =>
  messages.filter(({ message_type }) => message_type === "user").at(-1);

const withSteps = (shown: IMessage[], steps: IMessage["steps"]) => {
  const question = lastQuestion(shown);
  return shown.map((message) =>
    message === question ? { ...message, steps } : message,
  );
};

const withStep = (shown: IMessage[], step: IStep) =>
  // A step can be overtaken by the end of the answer.
  shown.at(-1)?.is_finished
    ? shown
    : withSteps(
        shown,
        new Map(lastQuestion(shown)?.steps).set(step.id, step),
      );

const withEvent = (shown: IMessage[], event: AnswerEvent): IMessage[] => {
  const next = withoutPlaceholder(event);
  const known = shown.find(({ id }) => id === next.id);
  if (known) {
    // After an error, the server starts the answer again.
    const again = !known.is_finished && !next.result;
    const changed = shown.map((message) =>
      message === known
        ? newer(again ? undefined : known, { ...known, ...next })
        : message,
    );
    if (again && known.result) return withSteps(changed, undefined);
    // The text only goes on when the steps are over. Their end can be missing.
    const steps = Array.from(lastQuestion(shown)?.steps?.values() ?? []);
    const goesOn =
      !next.is_finished && next.result.length > known.result.length;
    return goesOn && steps.some(({ state }) => state === "running")
      ? withSteps(
          changed,
          new Map(steps.map((step) => [step.id, { ...step, state: "done" }])),
        )
      : changed;
  }
  // Faster than the request for the saved conversation.
  const last = shown.at(-1);
  return last?.message_type === "user" && !last.is_finished
    ? [...shown, { message_type: "ai", has_errors: false, ...next }]
    : shown;
};

/** A question that the server has not taken. */
export interface UnsentQuestion {
  message: IMessage;
  /** The id of the message it was asked after. */
  after?: string;
  /** The ids of messages that cannot be this question, for example an older one with the same text. */
  others: string[];
}

/** Maybe only the reply to the question was lost. */
const savedIdOf = ({ message, others }: UnsentQuestion, loaded: IMessage[]) =>
  loaded.find(
    ({ id, message_type, result, voice_session_id }) =>
      message_type === "user" &&
      !voice_session_id &&
      result === message.result &&
      !others.includes(id),
  )?.id;

/** Without those the server has after all. One saved question stands for one of them. */
const withoutSaved = (
  questions: UnsentQuestion[],
  loaded: IMessage[],
  /** On its way right now. It takes its saved one first. */
  asked?: UnsentQuestion,
) => {
  const saved: string[] = [];
  const isSaved = (question: UnsentQuestion) => {
    const id = savedIdOf(question, loaded.filter(({ id }) => !saved.includes(id)));
    if (id) saved.push(id);
    return id !== undefined;
  };
  if (asked) isSaved(asked);
  return questions
    .filter((question) => !isSaved(question))
    .map((question) => ({ ...question, others: [...question.others, ...saved] }));
};

type Failure =
  | "sendFailed"
  | "stopFailed"
  | "regenerateFailed"
  | "answerBusy"
  | "answerFailed"
  | "answerLimit"
  | "tooManyRequests"
  | "unreachable"
  | "gone";

/** For a request that got no answer, or none that says more. */
const outage = (error: unknown): Failure =>
  error instanceof TooManyRequests
    ? "tooManyRequests"
    : error instanceof LimitReached
      ? "answerLimit"
      : "unreachable";

/** The conversation, where it is, and what every request to it needs. */
export type Server = ReturnType<typeof useMessages>["server"];

/** The messages of a conversation, with the answer that is being written. */
export function useMessages(
  { accountId, agentSlug, target }: WidgetSettings,
  { conversationId, messages: loaded }: IConversation,
  /** Whether the visitor still agrees to the privacy notice. */
  isAccepted: () => boolean,
) {
  const [messages, setMessages] = useState(() => adopt(loaded, []));
  const [unsent, setUnsent] = useState<UnsentQuestion[]>([]);
  /** For example deleted in another tab. */
  const [gone, setGone] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [failure, setFailure] = useState<Failure>();
  /** The id of the last answer that the visitor wanted written again. */
  const [renewed, setRenewed] = useState<string>();
  /** A request for an answer that is on its way. Resolves to nothing if it failed. */
  const sending = useRef<Promise<unknown>>(undefined);
  const asked = useRef<UnsentQuestion>(undefined);
  /** Odd while the server is asked to write an answer again. */
  const rewrites = useRef(0);
  /** An answer has ended meanwhile: the last one, told once more, or already the new one. */
  const unclearEnd = useRef(false);

  const last = messages.at(-1);
  const running = last !== undefined && !last.is_finished;
  const good = last && last.id === renewed && !running && !hasFailed(last);
  const back = good && last.error_reason;

  const server = useMemo(
    () =>
      [conversationId, target, createFetchConfig(agentSlug, accountId)] as const,
    [conversationId, target, agentSlug, accountId],
  );

  /** Resolves to nothing if there was no answer or the conversation is gone. */
  const reload = useCallback(async () => {
    if (!isAccepted()) return undefined;
    const before = rewrites.current;
    const conversation = await loadConversation(...server).catch(() => null);
    if (conversation === null) return undefined;
    setGone(!conversation);
    if (!conversation?.messages) return undefined;
    // Otherwise it may still have the answer that is written again.
    if (before % 2 === 0 && before === rewrites.current) {
      setMessages((shown) => adopt(conversation.messages, shown));
      const { current } = asked;
      setUnsent((questions) =>
        withoutSaved(questions, conversation.messages, current),
      );
    }
    return conversation.messages;
  }, [server, isAccepted]);

  useEffect(
    () =>
      subscribeChannel(conversationId, target, {
        // For what was sent while nobody listened.
        connected: reload,
        received: (event) => {
          if (event.is_finished && rewrites.current % 2) unclearEnd.current = true;
          else setMessages((shown) => withEvent(shown, event));
        },
        stepped: (step) => setMessages((shown) => withStep(shown, step)),
      }),
    [conversationId, target, reload],
  );

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(reload, SILENCE_MS);
    return () => clearInterval(timer);
  }, [running, messages, reload]);

  const setSteps = (steps: IMessage["steps"]) =>
    setMessages((shown) => withSteps(shown, steps));

  useEffect(() => {
    if (!back) return;
    // They were for the new answer.
    setSteps(undefined);
    // The rating is back too.
    reload();
  }, [back, reload]);

  /** Asks for an answer. Resolves to nothing if that failed. */
  const ask = async <T>(
    request: Promise<T | undefined>,
    refused: Failure,
    /** Maybe only the answer to the request was lost. */
    recover: () => Promise<T | undefined>,
  ) => {
    let reason = refused;
    setFailure(undefined);
    setGone(false);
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

  const send = async (text: string, again?: UnsentQuestion) => {
    setRenewed(undefined);
    const message: IMessage = {
      id: SENDING,
      message_type: "user",
      result: text,
      is_finished: false,
      has_errors: false,
    };
    const question = again ?? {
      message,
      after: messages.at(-1)?.id,
      others: messages.map(({ id }) => id),
    };
    const post = () => sendMessage(text, ...server);
    /** The first try may have reached the server. */
    const postAgain = async () => {
      const loaded = await reload();
      if (!isAccepted()) return undefined;
      if (!loaded) throw new Error("Not known whether the server has the question");
      return savedIdOf(question, loaded) ?? post();
    };
    const place = again ? unsent.indexOf(again) : unsent.length;
    setUnsent((questions) => questions.filter((other) => other !== again));
    setMessages((shown) => [...shown, message]);
    asked.current = question;
    const sentId = await ask(
      again ? postAgain() : post(),
      "sendFailed",
      async () => savedIdOf(question, (await reload()) ?? []),
    );
    asked.current = undefined;
    setUnsent((questions) =>
      sentId
        ? questions.map((other) => ({ ...other, others: [...other.others, sentId] }))
        : [...questions.slice(0, place), question, ...questions.slice(place)],
    );
    setMessages((shown) =>
      sentId && !shown.some(({ id }) => id === sentId)
        ? shown.map((message) =>
            message.id === SENDING ? { ...message, id: sentId } : message,
          )
        : shown.filter(({ id }) => id !== SENDING),
    );
    reload();
  };

  const stop = async () => {
    setFailure(undefined);
    setStopping(true);
    // Until the server has the request, there is nothing to stop.
    if (!sending.current || (await sending.current)) {
      const stopped = await stopAnswer(...server).catch(() => false);
      if (!stopped) setFailure("stopFailed");
      else if (last?.id === renewed) setSteps(undefined);
      await reload();
    }
    setStopping(false);
  };

  const change = (id: string, update: (shown: IMessage) => IMessage) =>
    setMessages((shown) =>
      shown.map((message) => (message.id === id ? update(message) : message)),
    );

  const regenerate = async (answer: IMessage) => {
    const steps = lastQuestion(messages)?.steps;
    rewrites.current++;
    unclearEnd.current = false;
    setRenewed(answer.id);
    setSteps(undefined);
    change(answer.id, () => ({
      ...answer,
      result: "",
      is_finished: false,
      has_errors: false,
      error_reason: null,
      // They were for the last one.
      feedback_sentiment: null,
      feedback: null,
    }));
    const asked = await ask(
      regenerateAnswer(answer.id, ...server).finally(() => rewrites.current++),
      hasFailed(answer) ? "answerFailed" : "regenerateFailed",
      async () => {
        const saved = (await reload())?.find(({ id }) => id === answer.id);
        if (!saved) change(answer.id, () => answer);
        return saved?.is_finished === false;
      },
    );
    if (!asked) setSteps(steps);
    else if (unclearEnd.current) reload();
  };

  /** Resolves to false if the feedback could not be saved. */
  const rate = async (answer: IMessage, feedback: IFeedback) => {
    const sentiment = await sendFeedback(answer.id, ...server, feedback).catch(
      () => undefined,
    );
    if (sentiment === undefined) return false;
    change(answer.id, (message) => ({
      ...message,
      feedback_sentiment: sentiment,
      feedback: sentiment && (feedback.comment ?? message.feedback),
    }));
    return true;
  };

  // Not before it is clear what becomes of the last question.
  const over = gone && last?.id !== SENDING;
  const shown = useMemo(
    () =>
      // Nothing more will come.
      over ? messages.map((message) => ({ ...message, is_finished: true })) : messages,
    [over, messages],
  );

  return {
    server,
    messages: shown,
    unsent,
    running: running && !over,
    stopping,
    failure: over
      ? "gone"
      : // An answer that ended on its own needs no stop any more.
        failure === "stopFailed" && !running
        ? undefined
        : (failure ?? (back ? REASONS[back] : undefined)),
    /** If there is a failure: whether the old answer is back. Unreachable, the server may still write a new one. */
    sameAnswer: good && !over && failure !== "unreachable",
    reload,
    send,
    stop,
    regenerate,
    rate,
  };
}
