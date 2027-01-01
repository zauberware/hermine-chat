import { Download } from "lucide-react";
import { memo, type ReactNode } from "react";
import Markdown, { defaultUrlTransform, type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { language, t } from "../translations";
import { ScrollBox } from "./ScrollBox";

/** A file of the server, not a page. */
export const isFile = (href: string) =>
  /^https?:\/\/[^/]+\/rails\/active_storage\//.test(href);

const isCall = (href: string) => /^tel:/i.test(href);

/** Not in place of the customer's page. */
export const Link = ({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) => {
  // A link to a page of a file is a source, to be read there.
  const isDownload = isFile(href) && !href.includes("#");
  // Without this, the browser opens a PDF or a picture.
  const download = `${href.includes("?") ? "&" : "?"}disposition=attachment`;
  return (
    <a
      href={isDownload ? href + download : href}
      // A call opens no page.
      target={isCall(href) ? undefined : "_blank"}
      rel="noopener noreferrer"
      className={className}
    >
      {children}
      {isDownload && (
        <>
          {" "}
          <Download
            role="img"
            lang={language()}
            aria-label={`(${t("download")})`}
            className="inline size-3.5 shrink-0 align-[-2px]"
          />
        </>
      )}
    </a>
  );
};

/** The address a link in a text of the server leads to, empty if it is refused. */
export const resolveUrl = (url: string, target?: string) =>
  isCall(url)
    ? url
    : defaultUrlTransform(target && /^\/(?!\/)/.test(url) ? target + url : url);

const COMPONENTS: Components = {
  // Refused addresses and marks of footnotes lead nowhere.
  a: ({ href, children }) =>
    !href || href.startsWith("#") ? (
      children
    ) : (
      <Link href={href}>{children}</Link>
    ),
  // Only on request: any host could be in there, and would get to know the visitor.
  img: ({ src, alt }) =>
    src ? (
      <Link href={src as string}>{alt || src}</Link>
    ) : (
      alt
    ),
  pre: ({ children }) => <ScrollBox as="pre">{children}</ScrollBox>,
  table: ({ children }) => <ScrollBox as="table">{children}</ScrollBox>,
};

const LOOKS = [
  "space-y-3 wrap-break-word",
  "[&_a]:font-semibold [&_a]:text-primary-text [&_a]:underline [&_a]:underline-offset-3 [&_a:hover]:text-foreground",
  "[&_:is(h1,h2,h3,h4)]:font-display [&_:is(h1,h2)]:text-lg [&_:is(h1,h2,h3,h4)]:font-medium",
  "[&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6",
  "[&_strong]:font-semibold [&_hr]:border-border-strong",
  "[&_blockquote]:border-l-2 [&_blockquote]:border-border-strong [&_blockquote]:pl-3",
  "[&_code]:rounded-sm [&_code]:bg-muted [&_code]:px-1 [&_code]:text-sm",
  "[&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-muted [&_pre]:p-3",
  "[&_table]:block [&_table]:overflow-x-auto [&_table]:text-sm [&_:is(td,th)]:border [&_:is(td,th)]:border-border [&_:is(td,th)]:px-3 [&_:is(td,th)]:py-2 [&_th]:bg-muted [&_th]:text-left",
  // Blinks at the end of what is there, as long as there is more to come.
  "aria-busy:after:inline-block aria-busy:after:h-4 aria-busy:after:w-0.5 aria-busy:after:bg-primary-text motion-safe:aria-busy:after:animate-pulse",
].join(" ");

/** A text from the server, of the AI or of the agent. No HTML, no foreign content. */
// Reading a long chat once more takes a slow phone half a second.
export const MarkdownText = memo(function MarkdownText({
  target,
  busy,
  children,
}: {
  /** Where addresses without a host lead, for the files of the server. Not set: to the page. */
  target?: string;
  /** There is more to come. */
  busy?: boolean;
  children: string;
}) {
  return (
    <div aria-busy={busy} className={LOOKS}>
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={COMPONENTS}
        urlTransform={(url) => resolveUrl(url, target)}
      >
        {children}
      </Markdown>
    </div>
  );
});
