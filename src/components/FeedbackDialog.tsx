import { useId, useState } from "react";
import { language, t } from "../translations";
import { RequestDialog } from "./RequestDialog";

/** Asks what the visitor thinks of an answer, and stays until the server has it. */
export function FeedbackDialog({
  comment,
  onSend,
  onClose,
}: {
  /** What to start with, for example the one sent before. The next takes its place. */
  comment: string;
  /** Resolves to false if the comment was not saved. */
  onSend: (comment: string, share: boolean) => Promise<boolean>;
  /** Gets the comment that was not sent. */
  onClose: (comment: string) => void;
}) {
  const [text, setText] = useState(comment);
  const [share, setShare] = useState(false);
  const hint = useId();

  return (
    <RequestDialog
      title={t("commentTitle")}
      look="primary"
      confirm={t("send")}
      working={t("sending")}
      failed={t("commentFailed")}
      incomplete={!text.trim()}
      onConfirm={() => onSend(text.trim(), share)}
      onClose={() => onClose(text)}
    >
      <div lang={language()} className="flex flex-col gap-3">
        <textarea
          rows={4}
          value={text}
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
      </div>
    </RequestDialog>
  );
}
