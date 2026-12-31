import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import type { IAgent, IConversation } from "../api";
import type { WidgetSettings } from "../settings";
import { language, t } from "../translations";
import { canDictate, useDictation } from "../useDictation";
import { useMessages } from "../useMessages";
import { useReadAloud } from "../useReadAloud";
import { Button } from "./Button";
import { Call } from "./Call";
import { Composer } from "./Composer";
import { hasStarted, Thread } from "./Thread";

/** After a call, the server gets the last words a moment later. */
const LAST_WORDS_MS = 2000;

/** The messages of a conversation and the field for the next one. */
export function Chat({
  settings,
  agent,
  conversation,
  isAccepted,
  starting,
  onStarted,
  onSend,
  takeAlong,
  onStartNew,
  title,
  calling,
  escape,
  atStake,
  onCallEnd,
}: {
  settings: WidgetSettings;
  agent: IAgent;
  conversation: IConversation;
  /** Whether the visitor still agrees to the privacy notice. */
  isAccepted: () => boolean;
  /** The visitor has just agreed to the privacy notice and is about to write. */
  starting: boolean;
  onStarted: () => void;
  onSend: () => void;
  /** What the visitor could not send any more, for the field of the next conversation. */
  takeAlong: RefObject<string>;
  onStartNew: () => void;
  title: string;
  /** The visitor talks to the assistant, or is about to. */
  calling: boolean;
  /** What the Escape key does while calling. */
  escape: RefObject<(() => void) | undefined>;
  /** What the visitor would leave behind with a new conversation. */
  atStake: RefObject<{ chat: boolean; call: boolean }>;
  onCallEnd: () => void;
}) {
  const {
    server,
    messages,
    unsent,
    running,
    stopping,
    failure,
    sameAnswer,
    reload,
    send,
    stop,
    regenerate,
    rate,
  } = useMessages(settings, conversation, isAccepted);
  const [draft, setDraft] = useState(takeAlong.current);
  const started = hasStarted(messages, unsent);
  useLayoutEffect(() => {
    const texts = [...unsent.map(({ message }) => message.result), draft];
    takeAlong.current = failure === "gone" ? texts.join("\n").trim() : "";
  });
  useLayoutEffect(() => {
    atStake.current.chat = started && failure !== "gone";
    return () => {
      atStake.current.chat = false;
    };
  }, [started, failure]);
  const field = useRef<HTMLTextAreaElement>(null);
  const dictation = useDictation(server, (text) => {
    flushSync(() =>
      setDraft((typed) => (typed.trim() ? `${typed.trimEnd()} ${text}` : text)),
    );
    // The new text is what the visitor has to check.
    field.current?.scrollTo(0, field.current.scrollHeight);
  });
  const readAloud = useReadAloud(server);
  useLayoutEffect(() => {
    if (!calling) return;
    // The call needs the microphone and the loudspeaker.
    readAloud.stop();
    dictation.release();
  }, [calling]);
  /** What was said in the last call is still missing. */
  const [awaitsCall, setAwaitsCall] = useState(false);
  // Waits while the chat is closed. Ends with the conversation: the next one does not need it.
  useEffect(() => {
    if (!awaitsCall) return;
    reload();
    const timer = setTimeout(() => {
      reload();
      setAwaitsCall(false);
    }, LAST_WORDS_MS);
    return () => clearTimeout(timer);
  }, [awaitsCall, reload]);

  /** On a phone, the keyboard would cover the messages. */
  const focusField = () => {
    if (matchMedia("(pointer: fine)").matches) field.current?.focus();
  };

  // Also when the chat was there before, a hidden <Activity> until now.
  useLayoutEffect(() => {
    if (!starting) return;
    onStarted();
    // Unless the visitor has gone on in the page.
    const root = field.current?.getRootNode() as Document | ShadowRoot | undefined;
    if (root?.activeElement) focusField();
  }, [starting]);

  const submit = (text: string) => {
    onSend();
    dictation.dismissResult();
    send(text);
  };

  if (calling) {
    return (
      <Call
        server={server}
        name={title}
        image={agent.imageUrl}
        answering={running}
        escape={escape}
        atStake={atStake}
        onOver={() => setAwaitsCall(true)}
        onClose={() => {
          flushSync(onCallEnd);
          focusField();
        }}
      />
    );
  }
  return (
    <div className="mx-auto flex min-h-60 w-full max-w-2xl flex-1 flex-col">
      <Thread
        messages={messages}
        unsent={unsent}
        onSendAgain={
          !running && failure !== "gone"
            ? (question) => {
                onSend();
                send(question.message.result, question);
              }
            : undefined
        }
        refused={failure !== undefined}
        target={settings.target}
        prompts={agent.prompts ?? []}
        onPrompt={submit}
        onRegenerate={(answer) => {
          onSend();
          readAloud.stop();
          regenerate(answer);
        }}
        readAloud={
          conversation.voice?.readAloud
            ? {
                ...readAloud,
                start: (answerId) => {
                  // The microphone would hear it.
                  dictation.release();
                  return readAloud.start(answerId);
                },
              }
            : undefined
        }
        onRate={rate}
      />
      <div
        role="status"
        lang={language()}
        className="flex flex-col items-start gap-2 px-4 text-xs text-destructive not-empty:pb-2"
      >
        {failure && t(failure) + (sameAnswer ? ` ${t("sameAnswer")}` : "")}
        {failure === "gone" && (
          <Button look="outline" onClick={onStartNew}>
            {t("newConversation")}
          </Button>
        )}
      </div>
      <Composer
        field={field}
        focusField={focusField}
        value={draft}
        onChange={setDraft}
        placeholder={
          settings.textInputPlaceholder ||
          (language() === "de" ? agent.inputPlaceholderDe : agent.inputPlaceholderEn) ||
          t("messagePlaceholder")
        }
        running={running}
        stopping={stopping}
        dictation={
          conversation.voice?.dictation && canDictate()
            ? {
                ...dictation,
                toggle: () => {
                  readAloud.stop();
                  dictation.toggle();
                },
              }
            : undefined
        }
        onSend={(text) => {
          setDraft("");
          submit(text);
        }}
        onStop={stop}
      />
    </div>
  );
}
