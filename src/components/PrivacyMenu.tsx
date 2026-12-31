import {
  ChevronDown,
  Copy,
  Download,
  FileText,
  Shield,
  ShieldOff,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { deleteConversationRemote, exportConversation } from "../api";
import type { WidgetSettings } from "../settings";
import { language, t } from "../translations";
import { createFetchConfig } from "../utils";
import { Button } from "./Button";
import { DeleteDialog } from "./DeleteDialog";
import { Dialog } from "./Dialog";
import { MarkdownText } from "./MarkdownText";

/** What visitors can do with their data: read the notice, copy the chat id, export and delete. */
export function PrivacyMenu({
  settings,
  conversationId,
  notice,
  onResult,
  onWithdraw,
  onDeleted,
}: {
  settings: WidgetSettings;
  /** Not set if there is no chat yet. */
  conversationId?: string;
  /** The privacy notice the visitor has agreed to. Otherwise it is on the screen anyway. */
  notice?: string;
  /** Something to tell the visitor. */
  onResult: (result: ReactNode) => void;
  /** Takes the consent back. */
  onWithdraw: () => void;
  onDeleted: () => void;
}) {
  const [open, setOpen] = useState<"menu" | "notice" | "deletion">();
  const [exporting, setExporting] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const isOpen = open === "menu";
  const close = () => setOpen(undefined);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!event.composedPath().includes(menu.current!)) close();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () =>
      document.removeEventListener("pointerdown", onPointerDown, true);
  }, [isOpen]);

  const copyId = async (conversationId: string) => {
    try {
      await navigator.clipboard.writeText(conversationId);
      onResult(t("idCopied"));
    } catch {
      // Without https there is no clipboard, and a page can forbid it.
      onResult(
        <>
          {t("idToCopy")}{" "}
          <span className="wrap-anywhere text-foreground select-all">
            {conversationId}
          </span>
        </>,
      );
    }
  };

  const download = async (conversationId: string) => {
    onResult(t("exporting"));
    setExporting(true);
    const { target, agentSlug, accountId } = settings;
    const outcome = await exportConversation(
      conversationId,
      target,
      createFetchConfig(agentSlug, accountId),
    ).catch(() => undefined);
    setExporting(false);
    onResult(
      outcome === "exported" ? (
        t("exported")
      ) : (
        <span className="text-destructive">{t(outcome ?? "exportFailed")}</span>
      ),
    );
  };

  const deleteChat = async (conversationId: string) => {
    const outcome = await deleteConversationRemote(conversationId, settings).catch(
      () => undefined,
    );
    if (outcome) {
      // First, because the dialog gives the focus back to the menu.
      flushSync(close);
      onResult(t(outcome));
      onDeleted();
    }
    return outcome !== undefined;
  };

  const item = (
    Icon: LucideIcon,
    label: string,
    onSelect: false | (() => void),
    look = "not-aria-disabled:hover:bg-accent",
  ) => (
    <li>
      <button
        type="button"
        aria-disabled={!onSelect}
        onClick={() => {
          if (!onSelect) return;
          // This button goes away. A dialog gives the focus back to there, too.
          trigger.current?.focus();
          close();
          onSelect();
        }}
        className={`flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-sm px-2 text-left text-sm aria-disabled:cursor-default aria-disabled:opacity-40 pointer-coarse:min-h-11 ${look}`}
      >
        <Icon className="size-4 shrink-0" />
        {label}
      </button>
    </li>
  );

  /** The chat that the actions are for. */
  const chat = settings.privacyActionsEnabled === false ? undefined : conversationId;
  if (!notice && !chat) return null;
  return (
    <>
      <div
        ref={menu}
        lang={language()}
        // In Safari, a clicked button takes no focus. It would go to the page then.
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !isOpen) return;
          // Closes the menu, not the chat.
          event.stopPropagation();
          trigger.current?.focus();
          close();
        }}
        onBlur={({ currentTarget, relatedTarget }) => {
          // Not for a dialog, which takes the focus too.
          if (!isOpen || !relatedTarget) return;
          if (!currentTarget.contains(relatedTarget)) close();
        }}
        className="relative w-fit outline-none"
      >
        <button
          ref={trigger}
          type="button"
          aria-expanded={isOpen}
          onClick={() => {
            // So that the same result is news again.
            if (!exporting) onResult(undefined);
            setOpen(isOpen ? undefined : "menu");
          }}
          className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs focus-visible:-outline-offset-2 text-muted-foreground transition-colors hover:text-foreground pointer-coarse:min-h-11"
        >
          <Shield className="size-3.5" />
          {t("privacy")}
          <ChevronDown className="size-3.5" />
        </button>
        {isOpen && (
          <ul className="absolute bottom-full left-0 z-10 w-64 rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-(--hermine-shadow-menu)">
            {notice && (
              <>
                {item(FileText, t("showNotice"), () => setOpen("notice"))}
                {item(ShieldOff, t("withdraw"), () => {
                  onResult(t(chat ? "withdrawnChatStays" : "withdrawn"));
                  onWithdraw();
                })}
              </>
            )}
            {chat && (
              <>
                {item(Copy, t("copyId"), () => copyId(chat))}
                {item(Download, t("export"), !exporting && (() => download(chat)))}
                {item(
                  Trash2,
                  t("deleteChat"),
                  // Not before the visitor has the copy.
                  !exporting && (() => setOpen("deletion")),
                  "text-destructive not-aria-disabled:hover:bg-destructive not-aria-disabled:hover:text-destructive-foreground",
                )}
              </>
            )}
          </ul>
        )}
      </div>
      {open === "notice" && notice && (
        <Dialog
          title={t("noticeTitle")}
          toRead
          onClose={close}
          buttons={
            <Button look="outline" onClick={close}>
              {t("close")}
            </Button>
          }
        >
          <MarkdownText>{notice}</MarkdownText>
        </Dialog>
      )}
      {open === "deletion" && chat && (
        <DeleteDialog onDelete={() => deleteChat(chat)} onClose={close} />
      )}
    </>
  );
}
