import { Check, Mic, SendHorizontal, Square } from "lucide-react";
import { useLayoutEffect, type RefObject } from "react";
import { flushSync } from "react-dom";
import { language, t } from "../translations";
import type { useDictation } from "../useDictation";
import { IconButton } from "./IconButton";
import { RecordingWave } from "./RecordingWave";

/** The field for the next message, the microphone, and one button that sends or stops. */
export function Composer({
  field,
  value,
  onChange,
  placeholder,
  running,
  stopping,
  dictation,
  onSend,
  onStop,
}: {
  field: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  running: boolean;
  stopping: boolean;
  /** Not set if the visitor cannot dictate. */
  dictation?: ReturnType<typeof useDictation>;
  onSend: (text: string) => void;
  onStop: () => void;
}) {
  const text = value.trim();
  const { waiting, stream, transcribing, result } = dictation ?? {};
  // Until the dictated text is there, the message is not complete.
  const canSend = text !== "" && !stream && !transcribing;

  /** For the next step. On a phone, the keyboard would cover the answer. */
  const focusField = () => {
    if (matchMedia("(pointer: fine)").matches) field.current?.focus();
  };

  // Grows with the text, up to the height the class allows.
  useLayoutEffect(() => {
    const { current } = field;
    if (!current) return;
    current.style.height = "auto";
    current.style.height = `${current.scrollHeight}px`;
    // Hidden, it has no height.
  }, [value, stream]);

  const submit = () => {
    if (canSend) onSend(text);
    else field.current?.focus();
  };

  return (
    <div
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
        if (!waiting && !stream && !transcribing) return;
        // The next one closes the chat.
        event.stopPropagation();
        dictation?.cancel();
      }}
      className="shrink-0 border-t border-border p-3"
    >
      <div className="flex items-end gap-2 rounded-panel border border-border-strong bg-card py-1.5 pr-1.5 pl-4 focus-within:border-foreground">
        {stream && (
          <span
            lang={language()}
            className="flex min-h-9 flex-1 items-center gap-3 text-sm text-muted-foreground pointer-coarse:min-h-11"
          >
            <RecordingWave stream={stream} />
            {t("listening")}
          </span>
        )}
        {/* 16px for fingers, or iOS zooms into the page. */}
        <textarea
          ref={field}
          rows={1}
          value={value}
          placeholder={placeholder}
          aria-label={t("message")}
          onChange={(event) => {
            dictation?.dismissResult();
            onChange(event.target.value);
          }}
          onKeyDown={(event) => {
            // While composing, for example Japanese, Enter belongs to the input method.
            if (
              event.key !== "Enter" ||
              event.shiftKey ||
              event.nativeEvent.isComposing ||
              // The same in Safari.
              event.keyCode === 229
            ) {
              return;
            }
            event.preventDefault();
            if (!running) submit();
          }}
          className={`my-1.5 max-h-24 flex-1 pointer-coarse:my-2.5 resize-none text-base outline-none placeholder:text-muted-foreground md:pointer-fine:text-sm md:pointer-fine:leading-6 ${stream ? "hidden" : ""}`}
        />
        {dictation && (
          <IconButton
            icon={stream ? Check : Mic}
            label={t(stream ? "dictateStop" : "dictate")}
            disabled={transcribing}
            onClick={() => {
              flushSync(dictation.toggle);
              if (stream) focusField();
            }}
            look={`rounded-pill ${stream ? "bg-primary text-primary-foreground hover:bg-primary-hover" : "text-muted-foreground hover:bg-accent hover:text-foreground"}`}
          />
        )}
        {/* Next to the check, it would look as if it ends the recording. */}
        {!stream && (
          <IconButton
            icon={running ? Square : SendHorizontal}
            label={t(running ? "stop" : "send")}
            disabled={running ? stopping : !canSend}
            onClick={() => {
              if (!running) submit();
              else if (!stopping) {
                onStop();
                focusField();
              }
            }}
            look="rounded-pill bg-primary text-primary-foreground hover:bg-primary-hover"
          />
        )}
      </div>
      {dictation && (
        <p
          role="status"
          lang={language()}
          className={`px-1 text-xs not-empty:pt-2 ${result && result !== "dictated" ? "text-destructive" : "text-muted-foreground"}`}
        >
          {waiting && t("microphoneWaiting")}
          {stream && t("dictateHint")}
          {transcribing && t("transcribing")}
          {result && t(result)}
        </p>
      )}
    </div>
  );
}
