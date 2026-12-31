import { ShieldCheck } from "lucide-react";
import { useId } from "react";
import { language, t } from "../translations";
import { Button } from "./Button";
import { MarkdownText } from "./MarkdownText";

/** The privacy notice of the agent, in place of the field until the visitor agrees. */
export function Consent({
  text,
  target,
  onAccept,
}: {
  text: string;
  target: string;
  onAccept: () => void;
}) {
  const title = useId();
  return (
    <div className="flex min-h-0 flex-col gap-3 border-t border-border p-3">
      {/* A long text scrolls, the button stays in sight. */}
      <div
        role="region"
        aria-labelledby={title}
        tabIndex={0}
        className="max-h-60 space-y-2 overflow-y-auto overscroll-contain rounded-lg bg-muted p-3 text-sm text-muted-foreground focus-visible:-outline-offset-2"
      >
        <p
          id={title}
          lang={language()}
          className="flex items-center gap-2 font-medium text-foreground"
        >
          <ShieldCheck className="size-4 shrink-0 text-primary" />
          {t("consentTitle")}
        </p>
        <MarkdownText target={target}>{text}</MarkdownText>
      </div>
      <Button look="primary" lang={language()} onClick={onAccept}>
        {t("consentAccept")}
      </Button>
    </div>
  );
}
