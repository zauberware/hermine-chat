import { Check, ChevronDown, LoaderCircle, Minus } from "lucide-react";
import { useState } from "react";
import type { IMessage } from "../api";
import { language, t } from "../translations";

const Running = () => (
  <LoaderCircle
    role="img"
    aria-label={t("stepRunning")}
    className="size-4.5 shrink-0 text-primary-text motion-safe:animate-spin"
  />
);

/** What the assistant does for an answer. Folded away as soon as there is a text to read. */
export function Steps({
  steps,
  answer,
}: {
  steps: NonNullable<IMessage["steps"]>;
  /** Not set as long as the server has not begun with it. */
  answer?: IMessage;
}) {
  const [open, setOpen] = useState(false);
  const ended = answer?.is_finished === true;
  const canFold = ended || Boolean(answer?.result.trim());

  // One line for each kind of work, the server has only a few texts. The latest is the last.
  const kinds = new Map<string, boolean>();
  for (const { label, state } of steps.values()) {
    const done = state === "done" && kinds.get(label) !== false;
    kinds.delete(label);
    kinds.set(label, done);
  }
  const lines = [...kinds];
  const current = ended ? undefined : lines.filter(([, done]) => !done).at(-1)?.[0];

  return (
    <div lang={language()} className="-mb-3 text-sm text-muted-foreground">
      {canFold && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-md text-left transition-colors hover:text-foreground pointer-coarse:min-h-11"
        >
          {current && <Running />}
          {current ?? t("steps")}
          <ChevronDown
            className={`size-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
      )}
      {(!canFold || open) && (
        <ol aria-label={t("steps")} className="space-y-2 py-1">
          {lines.map(([label, done]) => (
            // Atomic, so that a screen reader says what is done.
            <li key={label} aria-atomic className="flex items-center gap-2.5">
              {done ? (
                <Check
                  role="img"
                  aria-label={t("stepDone")}
                  strokeWidth={3}
                  className="size-4.5 shrink-0 rounded-pill bg-success-soft p-1 text-success-soft-foreground"
                />
              ) : ended ? (
                // Stopped, or the server has not sent the end.
                <Minus
                  role="img"
                  aria-label={t("stepEnded")}
                  strokeWidth={3}
                  className="size-4.5 shrink-0 rounded-pill bg-muted p-1"
                />
              ) : (
                <Running />
              )}
              {label}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
