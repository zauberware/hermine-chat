import { ArrowDown, Sparkles } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import type { IConversation, IMessage } from "../api";
import { language, t } from "../translations";
import { Message } from "./Message";
import { TypingIndicator } from "./TypingIndicator";

/** So close to the end, the thread follows the answer. */
const END_PX = 64;

export function Thread({
  messages,
  prompts,
  onPrompt,
}: {
  messages: IMessage[];
  prompts: IConversation["prompts"];
  onPrompt: (prompt: string) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [atEnd, setAtEnd] = useState(true);
  const last = messages.at(-1);
  const started = messages.some(({ message_type }) => message_type === "user");
  const examples = prompts.filter((prompt) => prompt?.trim());

  const scrollToEnd = () => {
    const { current } = scroller;
    if (current) current.scrollTop = current.scrollHeight;
  };
  // Whoever has scrolled up to read stays there, until the next question.
  const asks = last?.message_type === "user";
  useLayoutEffect(() => {
    if (atEnd || asks) scrollToEnd();
  }, [messages]);

  const notice = (
    // Who starts a chat has to know that an AI answers (EU AI Act, Art. 50).
    <p
      lang={language()}
      className="flex items-center gap-1.5 text-xs text-muted-foreground"
    >
      <Sparkles className="size-3 shrink-0" />
      {t("aiNotice")}
    </p>
  );

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={scroller}
        role="log"
        aria-label={t("messages")}
        tabIndex={0}
        onScroll={({ currentTarget }) => {
          const { scrollHeight, scrollTop, clientHeight } = currentTarget;
          setAtEnd(scrollHeight - scrollTop - clientHeight <= END_PX);
        }}
        className="h-full overflow-y-auto overscroll-contain px-4 focus-visible:-outline-offset-2"
      >
        <div
          className={`flex min-h-full flex-col gap-6 py-6 text-[15px] leading-relaxed ${started ? "" : "justify-end"}`}
        >
          {started && notice}
          {messages.map((message) => (
            <Message key={message.id} message={message} />
          ))}
          {/* An answer without a text shows it too. */}
          {asks && !last.is_finished && <TypingIndicator />}
          {!started && examples.length > 0 && (
            <ul aria-label={t("examples")} className="flex flex-wrap gap-2.5">
              {examples.map((prompt, index) => (
                <li key={index} className="max-w-full">
                  <button
                    type="button"
                    onClick={() => {
                      // The button goes away, the focus has to stay in the chat.
                      scroller.current?.focus();
                      onPrompt(prompt!);
                    }}
                    className="min-h-9 max-w-full cursor-pointer rounded-lg border border-border-strong px-4 py-2 text-left font-display font-medium wrap-break-word text-muted-foreground transition-colors hover:border-muted-foreground hover:text-foreground pointer-coarse:min-h-11"
                  >
                    {prompt}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!started && notice}
        </div>
      </div>
      {!atEnd && (
        <button
          type="button"
          lang={language()}
          aria-label={t("scrollToEnd")}
          title={t("scrollToEnd")}
          onClick={() => {
            scroller.current?.focus();
            scrollToEnd();
          }}
          className="absolute bottom-3 left-1/2 grid size-9 -translate-x-1/2 cursor-pointer place-items-center rounded-pill border border-border bg-background text-muted-foreground shadow-(--hermine-shadow-float) transition-colors hover:text-foreground pointer-coarse:size-11"
        >
          <ArrowDown className="size-4" />
        </button>
      )}
    </div>
  );
}
