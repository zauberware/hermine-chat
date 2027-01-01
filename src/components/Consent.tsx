import { ShieldCheck } from "lucide-react";
import { useId } from "react";
import { language, t } from "../translations";
import { Button } from "./Button";
import { MarkdownText } from "./MarkdownText";

/** The privacy notice of the agent, in place of the field until the visitor agrees. */
export function Consent({
  text,
  starting,
  onAccept,
}: {
  text: string;
  /** The visitor has agreed, the chat is on its way. */
  starting: boolean;
  onAccept: () => void;
}) {
  const title = useId();
  return (
    <div className="flex max-h-3/4 flex-col gap-3 border-t border-border p-3">
      {/* A long text scrolls, the button and the end of the chat stay in sight. */}
      <div
        role="region"
        aria-labelledby={title}
        tabIndex={0}
        className="min-h-0 space-y-2 overflow-y-auto overscroll-contain rounded-lg bg-muted scroll-hint-muted p-3 text-sm text-muted-foreground focus-visible:-outline-offset-2"
      >
        <p
          id={title}
          lang={language()}
          className="flex items-center gap-2 font-medium text-foreground"
        >
          <ShieldCheck className="size-4 shrink-0 text-primary-text" />
          {t("consentTitle")}
        </p>
        <MarkdownText>{text}</MarkdownText>
      </div>
      <Button
        look="primary"
        lang={language()}
        aria-disabled={starting}
        onClick={starting ? undefined : onAccept}
      >
        {t(starting ? "loading" : "consentAccept")}
      </Button>
    </div>
  );
}
