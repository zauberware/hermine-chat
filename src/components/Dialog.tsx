import {
  useId,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";
import { language } from "../translations";
import { ScrollBox } from "./ScrollBox";

/**
 * A dialog above the page, there as long as it is rendered. The browser gives the
 * focus back to what had it before, so that must still be there afterwards.
 */
export function Dialog({
  role,
  title,
  onClose,
  locked = false,
  toRead = false,
  buttons,
  children,
}: {
  /** For a question that needs an answer. */
  role?: "alertdialog";
  title: string;
  onClose: () => void;
  /** Escape does not close it. */
  locked?: boolean;
  /** A text to read. The focus starts at the title, not at the first link after it. */
  toRead?: boolean;
  buttons: ReactNode;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /** Not while the chat around it is hidden. */
  const wanted = useRef(false);
  const titleId = useId();
  const textId = useId();

  // Also when the chat around it is hidden: the page could not be used otherwise.
  useLayoutEffect(() => {
    const { current } = dialog;
    wanted.current = true;
    current?.showModal();
    if (toRead) heading.current?.focus();
    return () => {
      wanted.current = false;
      current?.close();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      role={role}
      aria-labelledby={titleId}
      aria-describedby={role && textId}
      // Escape closes the dialog, not the chat.
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        if (locked) event.preventDefault();
      }}
      onClose={({ currentTarget }) => {
        // The event comes late. With an effect that ran twice, it is open again.
        if (currentTarget.open) return;
        // A second Escape closes it, whatever onCancel says.
        if (!locked) onClose();
        else if (wanted.current) currentTarget.showModal();
      }}
      className="m-auto max-h-[calc(100%-32px)] w-full max-w-[calc(100%-32px)] flex-col gap-4 rounded-card border border-border bg-background p-6 text-foreground shadow-(--hermine-shadow-pop) backdrop:bg-[rgb(0_0_0/50%)] open:flex sm:max-w-lg"
    >
      <h2
        ref={heading}
        id={titleId}
        tabIndex={toRead ? -1 : undefined}
        lang={language()}
        className="outline-none font-display text-lg font-medium"
      >
        {title}
      </h2>
      <ScrollBox
        id={textId}
        className="min-h-0 overflow-y-auto overscroll-contain scroll-hint-background text-muted-foreground"
      >
        {children}
      </ScrollBox>
      <div
        lang={language()}
        className="flex shrink-0 flex-wrap justify-end gap-2"
      >
        {buttons}
      </div>
    </dialog>
  );
}
