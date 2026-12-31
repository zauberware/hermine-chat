import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import type { IConversation } from "../api";
import type { WidgetSettings } from "../settings";
import { language, t } from "../translations";
import { useDictation } from "../useDictation";
import { useMessages } from "../useMessages";
import { useReadAloud } from "../useReadAloud";
import { Button } from "./Button";
import { Call } from "./Call";
import { Composer } from "./Composer";
import { Consent } from "./Consent";
import { Thread } from "./Thread";

/** After a call, the server gets the last words a moment later. */
const LAST_WORDS_MS = 2000;

/** The messages of a conversation and the field for the next one. */
export function Chat({
  settings,
  conversation,
  accepted,
  onAccept,
  onSend,
  firstDraft,
  onStartNew,
  title,
  calling,
  escape,
  onCallEnd,
}: {
  settings: WidgetSettings;
  conversation: IConversation;
  /** The visitor has agreed to the privacy notice. */
  accepted: boolean;
  onAccept: () => void;
  onSend: () => void;
  firstDraft: string;
  /** With what the visitor has written, but could not send any more. */
  onStartNew: (draft: string) => void;
  title: string;
  /** The visitor talks to the assistant, or is about to. */
  calling: boolean;
  /** What the Escape key does while calling. */
  escape: RefObject<(() => void) | undefined>;
  onCallEnd: () => void;
}) {
  const {
    server,
    messages,
    unsent,
    running,
    stopping,
    failure,
    reload,
    send,
    sendAgain,
    stop,
    regenerate,
    rate,
  } = useMessages(settings, conversation);
  const [draft, setDraft] = useState(firstDraft);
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
  const { inputPlaceholderDe, inputPlaceholderEn } = conversation;

  /** On a phone, the keyboard would cover the messages. */
  const focusField = () => {
    if (matchMedia("(pointer: fine)").matches) field.current?.focus();
  };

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
        image={conversation.imageUrl}
        answering={running}
        escape={escape}
        onOver={() => {
          reload();
          setTimeout(reload, LAST_WORDS_MS);
        }}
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
          accepted && !running && failure !== "gone"
            ? (question) => {
                onSend();
                sendAgain(question);
              }
            : undefined
        }
        refused={failure !== undefined}
        target={settings.target}
        accepted={accepted}
        prompts={conversation.prompts}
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
        {failure && t(failure)}
        {failure === "gone" && (
          <Button
            look="outline"
            onClick={() =>
              onStartNew(
                [...unsent.map(({ message }) => message.result), draft]
                  .join("\n")
                  .trim(),
              )
            }
          >
            {t("newConversation")}
          </Button>
        )}
      </div>
      {accepted ? (
        <Composer
          field={field}
          focusField={focusField}
          value={draft}
          onChange={setDraft}
          placeholder={
            settings.textInputPlaceholder ||
            (language() === "de" ? inputPlaceholderDe : inputPlaceholderEn) ||
            t("messagePlaceholder")
          }
          running={running}
          stopping={stopping}
          dictation={
            conversation.voice?.dictation && dictation.possible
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
      ) : (
        <Consent
          text={conversation.privacyDisclaimer}
          onAccept={() => {
            flushSync(onAccept);
            focusField();
          }}
        />
      )}
    </div>
  );
}
