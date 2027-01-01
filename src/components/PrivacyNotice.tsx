import { useId, useLayoutEffect, useRef } from "react";
import { language, t } from "../translations";
import { Button } from "./Button";
import { MarkdownText } from "./MarkdownText";
import { ScrollBox } from "./ScrollBox";

/** The privacy notice to read again. It covers the chat and leaves the page around it alone. */
export function PrivacyNotice({
  notice,
  onClose,
}: {
  notice: string;
  onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();

  // At the title, not at the first link, which comes after the text.
  useLayoutEffect(() => heading.current?.focus(), []);

  return (
    <div
      role="dialog"
      aria-labelledby={titleId}
      // A click on the text must not take the focus out of here.
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        // Closes the notice, not the chat.
        event.stopPropagation();
        onClose();
      }}
      className="absolute inset-0 z-20 bg-background outline-none"
    >
      <div className="mx-auto flex h-full max-w-2xl flex-col gap-4 p-4">
        <h2
          ref={heading}
          id={titleId}
          tabIndex={-1}
          lang={language()}
          className="shrink-0 font-display text-lg font-medium outline-none"
        >
          {t("noticeTitle")}
        </h2>
        <ScrollBox className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-hint-background text-muted-foreground">
          <MarkdownText>{notice}</MarkdownText>
        </ScrollBox>
        <div lang={language()} className="flex shrink-0 justify-end">
          <Button look="outline" onClick={onClose}>
            {t("close")}
          </Button>
        </div>
      </div>
    </div>
  );
}
