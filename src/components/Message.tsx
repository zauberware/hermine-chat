import { Phone } from "lucide-react";
import { memo, type Ref } from "react";
import type { IMessage } from "../api";
import { language, t } from "../translations";
import { MarkdownText } from "./MarkdownText";

/** What to tell about an `error_reason`. */
export const REASONS = {
  busy: "answerBusy",
  failed: "regenerateFailed",
  limit: "answerLimit",
} as const;

/** An answer that ended without a text is as good as none. */
export const hasFailed = ({ has_errors, is_finished, result }: IMessage) =>
  has_errors || (is_finished && !result?.trim());

/** Who has written it. On the screen, the looks tell. */
const Speaker = ({ name }: { name: string }) => (
  <span lang={language()} className="sr-only select-none">
    {name}{" "}
  </span>
);

/** A question in a bubble, an answer, or the beginning of a call. */
export const Message = memo(function Message({
  ref,
  message,
  target,
}: {
  ref?: Ref<HTMLDivElement>;
  message: IMessage;
  target: string;
}) {
  const { message_type, result, is_finished, error_reason } = message;
  if (message_type === "user") {
    return (
      <p className="max-w-[80%] self-end rounded-lg border border-border bg-card px-4 py-3 wrap-break-word whitespace-pre-wrap shadow-(--hermine-shadow-bubble)">
        <Speaker name={t("you")} />
        {result}
      </p>
    );
  }
  if (message_type === "voice_call") {
    return (
      <p
        lang={language()}
        className="-mb-3 flex items-center gap-1.5 text-xs text-muted-foreground"
      >
        <Phone className="size-3 shrink-0" />
        {t("call")}
      </p>
    );
  }
  if (message_type !== "ai") return null;

  if (hasFailed(message)) {
    return (
      <p ref={ref} lang={language()} className="text-destructive">
        {t((error_reason && REASONS[error_reason]) ?? "answerFailed")}
      </p>
    );
  }
  if (!result?.trim()) return null;
  return (
    <div ref={ref}>
      <Speaker name={t("assistant")} />
      <MarkdownText target={target} busy={!is_finished}>
        {result}
      </MarkdownText>
    </div>
  );
});
