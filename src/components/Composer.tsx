import { SendHorizontal, Square } from "lucide-react";
import { useLayoutEffect, type RefObject } from "react";
import { t } from "../translations";
import { IconButton } from "./IconButton";

/** The field for the next message, and one button that sends or stops. */
export function Composer({
  field,
  value,
  onChange,
  placeholder,
  running,
  stopping,
  onSend,
  onStop,
}: {
  field: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  running: boolean;
  stopping: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
}) {
  const text = value.trim();

  // Grows with the text, up to the height the class allows.
  useLayoutEffect(() => {
    const { current } = field;
    if (!current) return;
    current.style.height = "auto";
    current.style.height = `${current.scrollHeight}px`;
  }, [value]);

  const submit = () => {
    if (text) onSend(text);
    else field.current?.focus();
  };

  return (
    <div className="shrink-0 border-t border-border p-3">
      <div className="flex items-end gap-2 rounded-panel border border-border-strong bg-card py-1.5 pr-1.5 pl-4 focus-within:border-foreground">
        {/* 16px for fingers, or iOS zooms into the page. */}
        <textarea
          ref={field}
          rows={1}
          value={value}
          placeholder={placeholder}
          aria-label={t("message")}
          onChange={(event) => onChange(event.target.value)}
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
          className="my-1.5 max-h-24 flex-1 pointer-coarse:my-2.5 resize-none text-base outline-none placeholder:text-muted-foreground md:pointer-fine:text-sm md:pointer-fine:leading-6"
        />
        <IconButton
          icon={running ? Square : SendHorizontal}
          label={t(running ? "stop" : "send")}
          disabled={running ? stopping : !text}
          onClick={() => {
            if (!running) submit();
            else if (!stopping) {
              onStop();
              // For the next question. On a phone, the keyboard would cover the answer.
              if (matchMedia("(pointer: fine)").matches) field.current?.focus();
            }
          }}
          look="rounded-pill bg-primary text-primary-foreground hover:bg-primary-hover"
        />
      </div>
    </div>
  );
}
