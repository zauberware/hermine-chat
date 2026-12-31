import { memo } from "react";
import type { IMessage } from "../api";
import { language, t } from "../translations";
import { MarkdownText } from "./MarkdownText";

/** A question in a bubble or an answer. What else the chat holds, for example a call, is not shown. */
export const Message = memo(function Message({
  message: { message_type, result, is_finished, has_errors, error_reason },
  target,
}: {
  message: IMessage;
  target: string;
}) {
  if (message_type === "user") {
    return (
      <p className="max-w-[80%] self-end rounded-lg border border-border bg-card px-4 py-3 wrap-break-word whitespace-pre-wrap shadow-(--hermine-shadow-bubble)">
        {result}
      </p>
    );
  }
  if (message_type !== "ai") return null;

  const isEmpty = !result?.trim();
  if (has_errors || (is_finished && isEmpty)) {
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
  if (isEmpty) return null;
  return (
    <MarkdownText target={target} busy={!is_finished}>
      {result}
    </MarkdownText>
  );
});
