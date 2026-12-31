import { useId, useState } from "react";
import { language, t } from "../translations";
import { Button } from "./Button";
import { Dialog } from "./Dialog";

/** Asks what the visitor thinks of an answer, and stays until the server has it. */
export function FeedbackDialog({
  comment,
  onSend,
  onClose,
}: {
  /** The one sent before, the next takes its place. */
  comment: string;
  /** Resolves to false if the comment was not saved. */
  onSend: (comment: string, share: boolean) => Promise<boolean>;
  onClose: () => void;
}) {
  const [text, setText] = useState(comment);
  const [share, setShare] = useState(false);
  const [state, setState] = useState<"writing" | "sending" | "failed">(
    "writing",
  );
  const hint = useId();
  const sending = state === "sending";
  const blocked = sending || !text.trim();

  return (
    <Dialog
      title={t("commentTitle")}
      locked={sending}
      onClose={onClose}
      buttons={
        <>
          <Button
            look="outline"
            aria-disabled={sending}
            onClick={() => {
              if (!sending) onClose();
            }}
          >
            {t("cancel")}
          </Button>
          <Button
            look="primary"
            aria-disabled={blocked}
            onClick={async () => {
              if (blocked) return;
              setState("sending");
              if (!(await onSend(text.trim(), share))) setState("failed");
            }}
          >
            {t("commentSend")}
          </Button>
        </>
      }
    >
      <div lang={language()} className="flex flex-col gap-3">
        <textarea
          rows={4}
          value={text}
          readOnly={sending}
          placeholder={t("commentPlaceholder")}
          aria-label={t("commentLabel")}
          onChange={(event) => setText(event.target.value)}
          className="resize-none rounded-md border border-border-strong bg-card px-3 py-2 text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-foreground md:pointer-fine:text-sm"
        />
        <div className="text-xs">
          <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm text-foreground pointer-coarse:min-h-11">
            <input
              type="checkbox"
              checked={share}
              aria-describedby={hint}
              onChange={(event) => setShare(event.target.checked)}
              className="size-4 shrink-0 cursor-pointer accent-primary"
            />
            {t("share")}
          </label>
          <p id={hint}>{t("shareHint")}</p>
        </div>
        <p
          role="status"
          className={`empty:hidden ${sending ? "" : "text-destructive"}`}
        >
          {sending && t("sending")}
          {state === "failed" && t("commentFailed")}
        </p>
      </div>
    </Dialog>
  );
}
