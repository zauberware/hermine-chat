import { memo } from "react";
import Markdown, { defaultUrlTransform, type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { IMessage } from "../api";
import { language, t } from "../translations";

const COMPONENTS: Components = {
  // Not in place of the customer's page. Refused addresses and marks of footnotes lead nowhere.
  a: ({ href, children }) =>
    !href || href.startsWith("#") ? (
      children
    ) : (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    ),
  // Only on request: any host could be in there, and would get to know the visitor.
  img: ({ src, alt }) =>
    src ? (
      <a href={src as string} target="_blank" rel="noopener noreferrer">
        {alt || src}
      </a>
    ) : (
      alt
    ),
};

const MARKDOWN = [
  "space-y-3 wrap-break-word",
  "[&_a]:font-semibold [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-3 [&_a:hover]:text-primary-hover",
  "[&_:is(h1,h2,h3,h4)]:font-display [&_:is(h1,h2)]:text-lg [&_:is(h1,h2,h3,h4)]:font-medium",
  "[&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6",
  "[&_strong]:font-semibold [&_hr]:border-border-strong",
  "[&_blockquote]:border-l-2 [&_blockquote]:border-border-strong [&_blockquote]:pl-3",
  "[&_code]:rounded-sm [&_code]:bg-muted [&_code]:px-1 [&_code]:text-sm",
  "[&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-muted [&_pre]:p-3",
  "[&_table]:block [&_table]:overflow-x-auto [&_table]:text-sm [&_:is(td,th)]:border [&_:is(td,th)]:border-border [&_:is(td,th)]:px-3 [&_:is(td,th)]:py-2 [&_th]:bg-muted [&_th]:text-left",
  // Blinks at the end of what is there, as long as there is more to come.
  "aria-busy:after:inline-block aria-busy:after:h-4 aria-busy:after:w-0.5 aria-busy:after:bg-primary motion-safe:aria-busy:after:animate-pulse",
].join(" ");

/** A question in a bubble or an answer. What else the chat holds, for example a call, is not shown. */
export const Message = memo(function Message({
  message: { message_type, result, is_finished, has_errors },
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
        {t("answerFailed")}
      </p>
    );
  }
  if (isEmpty) return null;
  return (
    <div aria-busy={!is_finished} className={MARKDOWN}>
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={COMPONENTS}
        // The server names its own files without itself.
        urlTransform={(url) =>
          defaultUrlTransform(/^\/(?!\/)/.test(url) ? target + url : url)
        }
      >
        {result}
      </Markdown>
    </div>
  );
});
