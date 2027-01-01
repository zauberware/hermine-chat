import { language, t } from "../translations";
import { RequestDialog } from "./RequestDialog";

/** Asks before the chat is deleted, and stays until the server has done it. */
export const DeleteDialog = ({
  endsCall,
  onDelete,
  onClose,
}: {
  /** The visitor is in a call. */
  endsCall: boolean;
  /** Resolves to false if the chat is still there. */
  onDelete: () => Promise<boolean>;
  onClose: () => void;
}) => (
  <RequestDialog
    role="alertdialog"
    title={t("deleteTitle")}
    look="destructive"
    confirm={t("deleteConfirm")}
    working={t("deleting")}
    failed={t("deleteFailed")}
    onConfirm={onDelete}
    onClose={onClose}
  >
    <div lang={language()} className="space-y-2">
      {endsCall && <p>{t("endsCall")}</p>}
      <p>{t("deleteText")}</p>
    </div>
  </RequestDialog>
);
