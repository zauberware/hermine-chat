import { FileText, Globe } from "lucide-react";
import { memo } from "react";
import Markdown, { type Components, type ExtraProps } from "react-markdown";
import remarkGfm from "remark-gfm";
import { language, t } from "../translations";
import { isFile, Link, resolveUrl } from "./MarkdownText";

type Element = NonNullable<ExtraProps["node"]>;
type Node = Element | Element["children"][number];

const linksIn = (nodes: Node[]): Element[] =>
  nodes.flatMap((node) =>
    node.type !== "element"
      ? []
      : node.tagName === "a"
        ? [node]
        : linksIn(node.children),
  );

const textOf = (node: Node): string =>
  node.type === "element"
    ? node.children.map(textOf).join("")
    : node.type === "text"
      ? node.value
      : "";

/** The AI often only writes a number as the text of a link, or the address itself. */
const nameOf = (href: string, text: string) => {
  if (/\p{L}/u.test(text) && !/^(https?:|www\.)/i.test(text)) return text;
  let address = href.replace(/^https?:\/\/(www\.)?|[?#].*$|\/$/g, "");
  try {
    address = decodeURIComponent(address);
  } catch {
    // Not in UTF-8. The address is still a name.
  }
  return isFile(href) ? address.split("/").at(-1)! : address;
};

/** Leaves nothing of an answer but a list of the pages and files it links to, if there are any. */
const onlySources = (target: string) => (tree: { children: Node[] }) => {
  const sources = new Map<string, Element>();
  for (const link of linksIn(tree.children)) {
    const href = resolveUrl(String(link.properties.href), target);
    // Several places of a page or file are one source.
    const [address] = href.split("#");
    if (!/^https?:/i.test(href) || sources.has(address)) continue;
    sources.set(address, {
      type: "element",
      tagName: "a",
      properties: { href },
      children: [{ type: "text", value: nameOf(href, textOf(link).trim()) }],
    });
  }
  const list: Element = {
    type: "element",
    tagName: "ul",
    properties: {},
    children: [...sources.values()],
  };
  tree.children = sources.size > 0 ? [list] : [];
};

const COMPONENTS: Components = {
  ul: ({ children }) => (
    <ul
      lang={language()}
      aria-label={t("sources")}
      className="-mt-2 flex flex-wrap gap-2"
    >
      {children}
    </ul>
  ),
  a: ({ href, children }) => {
    const Icon = isFile(href!) ? FileText : Globe;
    return (
      <li className="max-w-full">
        <Link
          href={href!}
          className="flex min-h-7 items-center gap-1.5 rounded-pill border border-border bg-card px-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground pointer-coarse:min-h-11"
        >
          <Icon className="size-3.5 shrink-0 text-primary-text" />
          <span className="truncate">{children}</span>
        </Link>
      </li>
    );
  },
};

/** The pages and files an answer links to, as chips. */
export const Sources = memo(function Sources({
  target,
  children,
}: {
  /** Where addresses without a host lead. */
  target: string;
  /** The answer, in Markdown. */
  children: string;
}) {
  return (
    <Markdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[[onlySources, target]]}
      components={COMPONENTS}
    >
      {children}
    </Markdown>
  );
});
