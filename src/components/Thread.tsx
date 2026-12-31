import { ArrowDown, Sparkles } from "lucide-react";
import { Fragment, useLayoutEffect, useRef, useState } from "react";
import type { IConversation, IFeedback, IMessage } from "../api";
import { language, t } from "../translations";
import type { UnsentQuestion } from "../useMessages";
import type { useReadAloud } from "../useReadAloud";
import { Announcer } from "./Announcer";
import { AnswerActions } from "./AnswerActions";
import { Button } from "./Button";
import { IconButton } from "./IconButton";
import { hasFailed, Message } from "./Message";
import { Sources } from "./Sources";
import { Steps } from "./Steps";
import { TypingIndicator } from "./TypingIndicator";

/** So close to the end, the thread follows the answer. */
const END_PX = 64;

export function Thread({
  messages,
  unsent,
  onSendAgain,
  refused,
  target,
  accepted,
  prompts,
  onPrompt,
  onRegenerate,
  readAloud,
  onRate,
}: {
  messages: IMessage[];
  unsent: UnsentQuestion[];
  /** Not set as long as nothing can be sent. */
  onSendAgain?: (question: UnsentQuestion) => void;
  /** The last question or the wish for a new answer has failed. */
  refused: boolean;
  target: string;
  /** Without the consent, nothing here can be sent to the server. */
  accepted: boolean;
  prompts: IConversation["prompts"];
  onPrompt: (prompt: string) => void;
  onRegenerate: (answer: IMessage) => void;
  /** Not set if the agent does not allow it. */
  readAloud?: ReturnType<typeof useReadAloud>;
  /** Resolves to false if the feedback could not be saved. */
  onRate: (answer: IMessage, feedback: IFeedback) => Promise<boolean>;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const lastMessage = useRef<HTMLDivElement>(null);
  const [atEnd, setAtEnd] = useState(true);
  const last = messages.at(-1);
  const start = messages.findIndex(({ message_type }) => message_type === "user");
  const started =
    start >= 0 ||
    unsent.length > 0 ||
    messages.some(({ message_type }) => message_type === "voice_call");
  // The last question and its answer.
  const steps = messages.slice(-2).flatMap((message) => [...(message.steps?.values() ?? [])]);
  const working = steps.some(({ state }) => state === "running");
  const examples = accepted ? prompts.filter((prompt) => prompt?.trim()) : [];

  const scrollToEnd = () => {
    const { current } = scroller;
    if (current) current.scrollTop = current.scrollHeight;
  };
  // Whoever has scrolled up to read stays there, until the next question.
  const asks = last?.message_type === "user";
  useLayoutEffect(() => {
    if (atEnd || asks) scrollToEnd();
    // The notice takes more room than the field.
  }, [messages, accepted]);
  // Its state and a failure are told below the answer.
  useLayoutEffect(() => {
    if (atEnd) scrollToEnd();
  }, [readAloud?.speech]);

  /** For a button that goes away: the focus has to stay in the chat. */
  const keepFocus = () => scroller.current?.focus();

  const belowAnswer = (message: IMessage, index: number) => {
    // The welcome is no answer.
    const isAnswer = start >= 0 && index > start && message.message_type === "ai";
    if (!isAnswer || !message.is_finished) return null;
    const regenerate = () => {
      keepFocus();
      onRegenerate(message);
    };
    return (
      <>
        {!hasFailed(message) && (
          <Sources target={target}>{message.result}</Sources>
        )}
        {accepted && (
          <AnswerActions
            answer={message}
            onRate={(feedback) => onRate(message, feedback)}
            // For what was said in a call, the server has no request to repeat.
            onRegenerate={
              message === last && !message.voice_session_id ? regenerate : undefined
            }
            readAloud={
              readAloud && {
                state:
                  readAloud.speech?.answerId === message.id
                    ? readAloud.speech.state
                    : undefined,
                start: () => readAloud.start(message.id),
                stop: readAloud.stop,
              }
            }
          />
        )}
      </>
    );
  };

  /** Where they were asked, or they would hide the next answer. */
  const unsentAfter = (id?: string) =>
    unsent
      .filter(({ after }) => after === id)
      .map((question, index) => (
        <Fragment key={index}>
          <Message message={question.message} target={target} />
          <div
            lang={language()}
            className="-mt-4 flex items-center gap-3 self-end text-xs text-destructive"
          >
            {t("unsent")}
            {onSendAgain && (
              <Button
                look="outline"
                onClick={() => {
                  keepFocus();
                  onSendAgain(question);
                }}
              >
                {t("tryAgain")}
              </Button>
            )}
          </div>
        </Fragment>
      ));

  const notice = (
    // Who starts a chat has to know that an AI answers (EU AI Act, Art. 50).
    <p
      lang={language()}
      className="flex items-center gap-1.5 text-xs text-muted-foreground"
    >
      <Sparkles className="size-3 shrink-0" />
      {t("aiNotice")}
    </p>
  );

  return (
    <div className="relative min-h-0 flex-1">
      <Announcer last={last} steps={steps} refused={refused} answer={lastMessage} />
      <div
        ref={scroller}
        role="log"
        // The announcer speaks for it.
        aria-live="off"
        aria-label={t("messages")}
        tabIndex={0}
        onScroll={({ currentTarget }) => {
          const { scrollHeight, scrollTop, clientHeight } = currentTarget;
          setAtEnd(scrollHeight - scrollTop - clientHeight <= END_PX);
        }}
        className="h-full overflow-y-auto overscroll-contain px-4 focus-visible:-outline-offset-2"
      >
        <div
          className={`relative flex min-h-full flex-col gap-6 py-6 text-[15px] leading-relaxed ${started ? "" : "justify-end"}`}
        >
          {started && notice}
          {unsentAfter()}
          {messages.map((message, index) => (
            <Fragment key={message.id}>
              <Message
                ref={message === last ? lastMessage : undefined}
                message={message}
                target={target}
              />
              {message.steps && (
                <Steps steps={message.steps} answer={messages[index + 1]} />
              )}
              {belowAnswer(message, index)}
              {unsentAfter(message.id)}
            </Fragment>
          ))}
          {last &&
            !last.is_finished &&
            !working &&
            (asks || !last.result.trim()) && <TypingIndicator />}
          {!started && examples.length > 0 && (
            <ul aria-label={t("examples")} className="flex flex-wrap gap-2.5">
              {examples.map((prompt, index) => (
                <li key={index} className="max-w-full">
                  <button
                    type="button"
                    onClick={() => {
                      keepFocus();
                      onPrompt(prompt!);
                    }}
                    className="min-h-9 max-w-full cursor-pointer rounded-lg border border-border-strong px-4 py-2 text-left font-display font-medium wrap-break-word text-muted-foreground transition-colors hover:border-muted-foreground hover:text-foreground pointer-coarse:min-h-11"
                  >
                    {prompt}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!started && notice}
        </div>
      </div>
      {!atEnd && (
        <IconButton
          icon={ArrowDown}
          label={t("scrollToEnd")}
          onClick={() => {
            keepFocus();
            scrollToEnd();
          }}
          look="rounded-pill border border-border bg-background text-muted-foreground shadow-(--hermine-shadow-float) hover:text-foreground"
          className="absolute bottom-3 left-1/2 -translate-x-1/2"
        />
      )}
    </div>
  );
}
