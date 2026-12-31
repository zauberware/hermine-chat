import Markdown, { defaultUrlTransform, type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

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

const LOOKS = [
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

/** A text from the server, of the AI or of the agent. No HTML, no foreign content. */
export const MarkdownText = ({
  target,
  busy,
  children,
}: {
  /** Where addresses without a host lead, for the files of the server. Not set: to the page. */
  target?: string;
  /** There is more to come. */
  busy?: boolean;
  children: string;
}) => (
  <div aria-busy={busy} className={LOOKS}>
    <Markdown
      remarkPlugins={[remarkGfm]}
      components={COMPONENTS}
      urlTransform={(url) =>
        defaultUrlTransform(
          target && /^\/(?!\/)/.test(url) ? target + url : url,
        )
      }
    >
      {children}
    </Markdown>
  </div>
);
