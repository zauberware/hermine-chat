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
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { language, t } from "../translations";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { MarkdownText } from "./MarkdownText";

/** What visitors can do with their data: read the notice, copy the chat id, export and delete. */
export function PrivacyMenu({
  conversationId,
  notice,
  exporting,
  onResult,
  onWithdraw,
  onExport,
  onDelete,
}: {
  /** The chat that the actions are for. Not set if there is none yet or the page hides them. */
  conversationId?: string;
  /** The privacy notice the visitor has agreed to. Otherwise it is on the screen anyway. */
  notice?: string;
  /** The export is on its way. */
  exporting: boolean;
  /** Something to tell the visitor. */
  onResult: (result: ReactNode) => void;
  /** Takes the consent back. */
  onWithdraw: () => void;
  onExport: () => void;
  /** Asks before it deletes anything. */
  onDelete: () => void;
}) {
  const [open, setOpen] = useState<"menu" | "notice">();
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const isOpen = open === "menu";
  const close = () => setOpen(undefined);

  // Withdrawn in another tab. The notice would come back with the next consent.
  useLayoutEffect(() => {
    if (!notice) close();
  }, [notice]);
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

  if (!notice && !conversationId) return null;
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
                {item(ShieldOff, t("withdraw"), onWithdraw)}
              </>
            )}
            {conversationId && (
              <>
                {item(Copy, t("copyId"), () => copyId(conversationId))}
                {item(Download, t("export"), !exporting && onExport)}
                {item(
                  Trash2,
                  t("deleteChat"),
                  // Not before the visitor has the copy.
                  !exporting && onDelete,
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
    </>
  );
}
