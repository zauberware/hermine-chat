import { FileText, Globe } from "lucide-react";
import { Children, memo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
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
const isName = (text: string) =>
  /\p{L}/u.test(text) && !/^(https?:|www\.)/i.test(text);

const nameOf = (address: string) => {
  const name = isFile(address)
    ? address.replace(/^.*\/|\?.*$/g, "")
    : address.replace(/^https?:\/\/(www\.)?/i, "");
  try {
    return decodeURIComponent(name);
  } catch {
    // Not in UTF-8.
    return name;
  }
};

/** Leaves nothing of an answer but a list of the pages and files it links to, if there are any. */
const onlySources = (target: string) => (tree: { children: Node[] }) => {
  const sources = new Map<string, { href: string; name?: string }>();
  for (const link of linksIn(tree.children)) {
    const href = resolveUrl(String(link.properties.href), target);
    if (!/^https?:/i.test(href)) continue;
    // Several places of a page or file are one source. With #/ or #! it is a page of its own.
    const address = href.replace(/\/?(#(?![/!]).*)?$/, "");
    const text = textOf(link).trim();
    const name = isName(text) ? text : undefined;
    const known = sources.get(address);
    if (!known || (name && !known.name)) sources.set(address, { href, name });
  }
  const list: Element = {
    type: "element",
    tagName: "ul",
    properties: {},
    children: Array.from(sources, ([address, { href, name }]) => ({
      type: "element",
      tagName: "a",
      properties: { href },
      children: [{ type: "text", value: name ?? nameOf(address) }],
    })),
  };
  tree.children = sources.size > 0 ? [list] : [];
};

/** So many fit below an answer without pushing it out of sight. */
const FEW = 4;

function SourceList({ children }: { children?: ReactNode }) {
  const [all, setAll] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const chips = Children.toArray(children);
  const toggle = () => {
    flushSync(() => setAll(!all));
    // Or the keyboard goes on behind the chips that came.
    if (!all) list.current?.querySelectorAll("a")[FEW].focus();
  };
  return (
    <div
      lang={language()}
      className="-mt-2 space-y-1.5 text-xs text-muted-foreground"
    >
      <p aria-hidden>{t("sources")}</p>
      <ul ref={list} aria-label={t("sources")} className="flex flex-wrap gap-2">
        {all ? chips : chips.slice(0, FEW)}
        {chips.length > FEW && (
          <li>
            <button
              type="button"
              aria-expanded={all}
              onClick={toggle}
              className="min-h-7 cursor-pointer rounded-md px-1 underline underline-offset-3 transition-colors hover:text-foreground pointer-coarse:min-h-11"
            >
              {all ? t("sourcesFew") : `${t("sourcesAll")} (${chips.length})`}
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}

const COMPONENTS: Components = {
  ul: SourceList,
  a: ({ href, children }) => {
    const Icon = isFile(href!) ? FileText : Globe;
    return (
      <li className="max-w-full">
        <Link
          href={href!}
          className="flex min-h-7 items-center gap-1.5 rounded-pill border border-border bg-card px-2.5 font-semibold transition-colors hover:text-foreground pointer-coarse:min-h-11"
        >
          <Icon className="size-3.5 shrink-0 text-primary-text" />
          <span title={String(children)} className="line-clamp-2 py-1 wrap-anywhere">
            {children}
          </span>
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
