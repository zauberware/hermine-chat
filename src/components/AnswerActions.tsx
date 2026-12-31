import { RotateCcw } from "lucide-react";
import type { IMessage } from "../api";
import { language, t } from "../translations";
import { Button } from "./Button";
import { IconButton } from "./IconButton";
import { hasFailed } from "./Message";

/** What a visitor can do with a finished answer. */
export function AnswerActions({
  answer,
  onRegenerate,
}: {
  answer: IMessage;
  /** Only for the last answer, the ones after it build on the others. */
  onRegenerate?: () => void;
}) {
  if (!onRegenerate) return null;
  if (hasFailed(answer)) {
    // Until the limit is lifted, the next try fails too.
    if (answer.error_reason === "limit") return null;
    return (
      <Button
        look="outline"
        lang={language()}
        onClick={onRegenerate}
        className="-mt-3 self-start"
      >
        {t("tryAgain")}
      </Button>
    );
  }
  return (
    <div className="-mt-4 -ml-2.5 flex text-muted-foreground">
      <IconButton
        icon={RotateCcw}
        label={t("regenerate")}
        onClick={onRegenerate}
      />
    </div>
  );
}
