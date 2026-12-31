import { language, t } from "../translations";
import { RequestDialog } from "./RequestDialog";

/** Asks before the visitor leaves a chat behind that is stored on the server. */
export const NewConversationDialog = ({
  endsCall,
  onDelete,
  onStart,
  onClose,
}: {
  /** The visitor is in a call. */
  endsCall: boolean;
  /** Deletes the last chat first. Resolves to false if it is still there. Not set if the page hides that. */
  onDelete?: () => Promise<boolean>;
  /** Without deleting anything. */
  onStart: () => void;
  onClose: () => void;
}) => (
  <RequestDialog
    role="alertdialog"
    title={t("newTitle")}
    look={onDelete ? "destructive" : "primary"}
    confirm={t(onDelete ? "newDelete" : "newStart")}
    other={onDelete && { label: t("newKeep"), onClick: onStart }}
    working={t("deleting")}
    failed={t("deleteFailed")}
    onConfirm={
      onDelete ??
      (async () => {
        onStart();
        return true;
      })
    }
    onClose={onClose}
  >
    <div lang={language()} className="space-y-2">
      {endsCall && <p>{t("newEndsCall")}</p>}
      <p>{t(onDelete ? "newText" : "newTextStays")}</p>
    </div>
  </RequestDialog>
);
