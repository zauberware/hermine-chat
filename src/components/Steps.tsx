import { Check, ChevronDown, LoaderCircle } from "lucide-react";
import { useState } from "react";
import type { IMessage } from "../api";
import { language, t } from "../translations";

const StateIcon = ({ running }: { running: boolean }) =>
  running ? (
    <LoaderCircle
      role="img"
      aria-label={t("stepRunning")}
      className="size-4.5 shrink-0 text-primary-text motion-safe:animate-spin"
    />
  ) : (
    <Check
      role="img"
      aria-label={t("stepDone")}
      strokeWidth={3}
      className="size-4.5 shrink-0 rounded-pill bg-success-soft p-1 text-success-soft-foreground"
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
  const canFold = answer && (answer.is_finished || answer.result.trim() !== "");

  // One line for each kind of work, the server has only a few texts.
  const kinds = new Map<string, boolean>();
  for (const { label, state } of steps.values()) {
    // The end of a step can be missing.
    const running = state === "running" && !answer?.is_finished;
    kinds.set(label, kinds.get(label) || running);
  }
  const lines = [...kinds];

  return (
    <div lang={language()} className="-mb-3 text-sm text-muted-foreground">
      {canFold && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-md transition-colors hover:text-foreground pointer-coarse:min-h-11"
        >
          <StateIcon running={lines.some(([, running]) => running)} />
          {t("steps")}
          <ChevronDown
            className={`size-4 transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
      )}
      {(!canFold || open) && (
        <ol
          aria-label={t("steps")}
          className={`space-y-2 py-1 ${canFold ? "pl-7" : ""}`}
        >
          {lines.map(([label, running]) => (
            <li key={label} className="flex items-center gap-2.5">
              <StateIcon running={running} />
              {label}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
