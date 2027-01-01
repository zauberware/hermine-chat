import { useState, type ComponentProps, type ReactNode } from "react";
import { language, t } from "../translations";
import { Button } from "./Button";
import { Dialog } from "./Dialog";

/** A dialog that sends something to the server, and stays until that has worked. */
export function RequestDialog({
  look,
  confirm,
  other,
  working,
  failed,
  incomplete = false,
  onConfirm,
  onClose,
  children,
  ...dialog
}: Pick<ComponentProps<typeof Dialog>, "role" | "title" | "onClose"> & {
  look: ComponentProps<typeof Button>["look"];
  /** The text of the button that sends it. */
  confirm: string;
  /** A second way to go on, which needs no answer of the server. */
  other?: { label: string; onClick: () => void };
  working: string;
  failed: string;
  /** There is nothing to send yet. */
  incomplete?: boolean;
  /** Resolves to false if it did not work. */
  onConfirm: () => Promise<boolean>;
  children: ReactNode;
}) {
  const [state, setState] = useState<"asking" | "working" | "failed">("asking");
  const busy = state === "working";

  return (
    <Dialog
      {...dialog}
      locked={busy}
      onClose={onClose}
      buttons={
        <>
          <Button
            look="outline"
            aria-disabled={busy}
            onClick={() => {
              if (!busy) onClose();
            }}
          >
            {t("cancel")}
          </Button>
          {other && (
            <Button
              look="outline"
              aria-disabled={busy}
              onClick={busy ? undefined : other.onClick}
            >
              {other.label}
            </Button>
          )}
          <Button
            look={look}
            aria-disabled={busy || incomplete}
            onClick={async () => {
              if (busy || incomplete) return;
              setState("working");
              if (!(await onConfirm())) setState("failed");
            }}
          >
            {confirm}
          </Button>
        </>
      }
    >
      {children}
      <p
        role="status"
        lang={language()}
        className={`not-empty:mt-3 ${busy ? "" : "text-destructive"}`}
      >
        {busy && working}
        {state === "failed" && failed}
      </p>
    </Dialog>
  );
}
