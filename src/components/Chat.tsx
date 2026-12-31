import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { IConversation } from "../api";
import type { WidgetSettings } from "../settings";
import { language, t } from "../translations";
import { useDictation } from "../useDictation";
import { useMessages } from "../useMessages";
import { useReadAloud } from "../useReadAloud";
import { Composer } from "./Composer";
import { Consent } from "./Consent";
import { Thread } from "./Thread";

/** The messages of a conversation and the field for the next one. */
export function Chat({
  settings,
  conversation,
  accepted,
  onAccept,
  onSend,
}: {
  settings: WidgetSettings;
  conversation: IConversation;
  /** The visitor has agreed to the privacy notice. */
  accepted: boolean;
  onAccept: () => void;
  onSend: () => void;
}) {
  const {
    server,
    messages,
    running,
    stopping,
    failure,
    send,
    stop,
    regenerate,
    rate,
  } = useMessages(settings, conversation);
  const [draft, setDraft] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const dictation = useDictation(server, (text) => {
    flushSync(() =>
      setDraft((typed) => (typed.trim() ? `${typed.trimEnd()} ${text}` : text)),
    );
    // The new text is what the visitor has to check.
    field.current?.scrollTo(0, field.current.scrollHeight);
  });
  const readAloud = useReadAloud(server);
  const { inputPlaceholderDe, inputPlaceholderEn } = conversation;

  const submit = async (text: string) => {
    onSend();
    dictation.dismissResult();
    // The visitor may have gone on writing in the meantime.
    if (!(await send(text))) setDraft((next) => next || text);
  };

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col">
      <Thread
        messages={messages}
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
      <p
        role="status"
        lang={language()}
        className="px-4 pb-2 text-xs text-destructive empty:hidden"
      >
        {failure && t(failure)}
      </p>
      {accepted ? (
        <Composer
          field={field}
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
            // On a phone, the keyboard would cover the examples.
            if (matchMedia("(pointer: fine)").matches) field.current?.focus();
          }}
        />
      )}
    </div>
  );
}
