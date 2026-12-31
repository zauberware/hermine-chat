import { useState } from "react";
import { language, t } from "../translations";
import { Button } from "./Button";
import { Dialog } from "./Dialog";

/** Asks before the chat is deleted, and stays until the server has done it. */
export function DeleteDialog({
  onDelete,
  onClose,
}: {
  /** Resolves to false if the chat is still there. */
  onDelete: () => Promise<boolean>;
  onClose: () => void;
}) {
  const [state, setState] = useState<"asking" | "deleting" | "failed">(
    "asking",
  );
  const deleting = state === "deleting";

  return (
    <Dialog
      role="alertdialog"
      title={t("deleteTitle")}
      locked={deleting}
      onClose={onClose}
      buttons={
        <>
          <Button
            look="outline"
            aria-disabled={deleting}
            onClick={() => {
              if (!deleting) onClose();
            }}
          >
            {t("cancel")}
          </Button>
          <Button
            look="destructive"
            aria-disabled={deleting}
            onClick={async () => {
              if (deleting) return;
              setState("deleting");
              if (!(await onDelete())) setState("failed");
            }}
          >
            {t("deleteConfirm")}
          </Button>
        </>
      }
    >
      <p lang={language()}>{t("deleteText")}</p>
      <p
        role="status"
        lang={language()}
        className={`not-empty:mt-3 ${deleting ? "" : "text-destructive"}`}
      >
        {deleting && t("deleting")}
        {state === "failed" && t("deleteFailed")}
      </p>
    </Dialog>
  );
}
