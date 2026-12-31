import { memo } from "react";
import type { IMessage } from "../api";
import { language, t } from "../translations";
import { MarkdownText } from "./MarkdownText";

/** An answer that ended without a text is as good as none. */
export const hasFailed = ({ has_errors, is_finished, result }: IMessage) =>
  has_errors || (is_finished && !result?.trim());

/** A question in a bubble or an answer. What else the chat holds, for example a call, is not shown. */
export const Message = memo(function Message({
  message,
  target,
}: {
  message: IMessage;
  target: string;
}) {
  const { message_type, result, is_finished, error_reason } = message;
  if (message_type === "user") {
    return (
      <p className="max-w-[80%] self-end rounded-lg border border-border bg-card px-4 py-3 wrap-break-word whitespace-pre-wrap shadow-(--hermine-shadow-bubble)">
        {result}
      </p>
    );
  }
  if (message_type !== "ai") return null;

  if (hasFailed(message)) {
    return (
      <p lang={language()} className="text-destructive">
        {t(
          error_reason === "limit"
            ? "answerLimit"
            : error_reason === "busy"
              ? "answerBusy"
              : "answerFailed",
        )}
      </p>
    );
  }
  if (!result?.trim()) return null;
  return (
    <MarkdownText target={target} busy={!is_finished}>
      {result}
    </MarkdownText>
  );
});
