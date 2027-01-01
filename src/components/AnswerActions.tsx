import { RotateCcw, Square, ThumbsDown, ThumbsUp, Volume2 } from "lucide-react";
import { useState } from "react";
import type { IFeedback, IMessage, Sentiment } from "../api";
import { language, t } from "../translations";
import type { SpeechState } from "../useReadAloud";
import { Button } from "./Button";
import { FeedbackDialog } from "./FeedbackDialog";
import { IconButton } from "./IconButton";
import { hasFailed } from "./Message";

/** What a visitor can do with a finished answer. */
export function AnswerActions({
  answer,
  onRate,
  onRegenerate,
  readAloud,
}: {
  answer: IMessage;
  /** Resolves to false if the feedback could not be saved. */
  onRate: (feedback: IFeedback) => Promise<boolean>;
  /** Only for the last answer, the ones after it build on the others. */
  onRegenerate?: () => void;
  /** Not set if the agent does not allow it. */
  readAloud?: { state?: SpeechState; start: () => void; stop: () => void };
}) {
  const { error_reason, feedback, feedback_sentiment } = answer;
  /** The rating that is on its way to the server. */
  const [next, setNext] = useState<Sentiment | null>();
  const [result, setResult] = useState<
    "ratingSaved" | "ratingFailed" | "commentSent"
  >();
  const [commenting, setCommenting] = useState(false);
  /** A comment that was not sent yet. */
  const [draft, setDraft] = useState<string>();

  if (hasFailed(answer)) {
    // Until the limit is lifted, the next try fails too.
    if (!onRegenerate || error_reason === "limit") return null;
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

  const thumb = (
    sentiment: Sentiment,
    icon: typeof ThumbsUp,
    label: string,
  ) => {
    const pressed = sentiment === (next === undefined ? feedback_sentiment : next);
    return (
      <IconButton
        icon={icon}
        label={label}
        pressed={pressed}
        onClick={async () => {
          if (next !== undefined) return;
          setResult(undefined);
          setNext(pressed ? null : sentiment);
          const saved = await onRate({
            sentiment,
            ...(pressed && { toggle: "1" }),
          });
          setNext(undefined);
          if (!saved) setResult("ratingFailed");
          else if (!pressed) setResult("ratingSaved");
        }}
      />
    );
  };

  const speech = readAloud?.state;
  const speaks = speech === "speechPreparing" || speech === "playing";

  return (
    <div lang={language()} className="-mt-4 text-muted-foreground">
      <div className="-ml-2.5 flex flex-wrap items-center">
        {readAloud && (
          <IconButton
            icon={speaks ? Square : Volume2}
            label={t(speaks ? "readAloudStop" : "readAloud")}
            onClick={speaks ? readAloud.stop : readAloud.start}
            look={`rounded-md ${speaks ? "bg-primary-soft text-primary-text *:fill-current" : "hover:bg-accent"}`}
          />
        )}
        {thumb("positive", ThumbsUp, t("goodAnswer"))}
        {thumb("negative", ThumbsDown, t("badAnswer"))}
        {onRegenerate && (
          <IconButton
            icon={RotateCcw}
            label={t("regenerate")}
            onClick={() => {
              // The rating would end up on the next answer.
              if (next === undefined) onRegenerate();
            }}
          />
        )}
        {feedback_sentiment && (
          <button
            type="button"
            onClick={() => {
              setResult(undefined);
              setCommenting(true);
            }}
            className="min-h-9 cursor-pointer rounded-md px-2 text-sm underline underline-offset-3 transition-colors hover:text-foreground pointer-coarse:min-h-11"
          >
            {t("comment")}
          </button>
        )}
      </div>
      {readAloud && (
        <p
          role="status"
          className={`text-xs ${speaks ? "" : "text-destructive"}`}
        >
          {speech && speech !== "playing" && t(speech)}
        </p>
      )}
      <p
        role="status"
        className={`text-xs ${result === "ratingFailed" ? "text-destructive" : ""}`}
      >
        {result && t(result)}
      </p>
      {commenting && feedback_sentiment && (
        <FeedbackDialog
          comment={draft ?? feedback ?? ""}
          onClose={(comment) => {
            setCommenting(false);
            setDraft(comment);
          }}
          onSend={async (comment, share_conversation) => {
            const saved = await onRate({
              sentiment: feedback_sentiment,
              comment,
              share_conversation,
            });
            if (saved) {
              setCommenting(false);
              setDraft(undefined);
              setResult("commentSent");
            }
            return saved;
          }}
        />
      )}
    </div>
  );
}
