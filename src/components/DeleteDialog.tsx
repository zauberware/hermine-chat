import { language, t } from "../translations";
import { RequestDialog } from "./RequestDialog";

/** Asks before the chat is deleted, and stays until the server has done it. */
export const DeleteDialog = ({
  onDelete,
  onClose,
}: {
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
    <p lang={language()}>{t("deleteText")}</p>
  </RequestDialog>
);
