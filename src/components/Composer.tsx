import { SendHorizontal, Square } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { language, t } from "../translations";

/** The field for the next message, and one button that sends or stops. */
export function Composer({
  value,
  onChange,
  placeholder,
  running,
  stopping,
  onSend,
  onStop,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  running: boolean;
  stopping: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const text = value.trim();
  const label = t(running ? "stop" : "send");
  const Icon = running ? Square : SendHorizontal;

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
        {/* 16px on phones, or iOS zooms into the page. */}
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
              event.nativeEvent.isComposing
            ) {
              return;
            }
            event.preventDefault();
            if (!running) submit();
          }}
          className="my-1.5 max-h-24 flex-1 pointer-coarse:my-2.5 resize-none text-base outline-none placeholder:text-muted-foreground md:text-sm md:leading-6"
        />
        {/* Never disabled, or the focus would be lost each time. */}
        <button
          type="button"
          lang={language()}
          aria-label={label}
          title={label}
          aria-disabled={running ? stopping : !text}
          onClick={() => {
            if (!running) submit();
            else if (!stopping) onStop();
          }}
          className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-pill bg-primary text-primary-foreground transition-colors hover:bg-primary-hover aria-disabled:opacity-40 pointer-coarse:size-11"
        >
          <Icon className="size-4" />
        </button>
      </div>
    </div>
  );
}
