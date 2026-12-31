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

/** An address, or a word with a dot such as example.com. Not the name of a document. */
const isAddress = (text: string) =>
  /^(https?:|www\.)|^\S+\.\p{L}{2,}\S*$/iu.test(text) &&
  !/^[^/]+\.(pdf|docx?|xlsx?)$/i.test(text);

/** The AI often only writes a number as the text of a link, or an address, maybe of another page. */
const isName = (text: string) => /\p{L}/u.test(text) && !isAddress(text);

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

/** The domain, or the name of a file. */
const siteOf = (address: string) => nameOf(address).split("/")[0];

type Source = { address: string; href: string; name?: string };

/** What a source is called. With the name of another one, it also says where it leads. */
const labelOf = ({ address, name }: Source, sources: Source[]) => {
  const whole = nameOf(address);
  if (!name) return whole;
  const site = siteOf(address);
  const twins = sources.filter(
    (other) => other.name?.toLowerCase() === name.toLowerCase(),
  );
  if (twins.length === 1) return name;
  const onSite = twins.filter((twin) => siteOf(twin.address) === site);
  return `${name} (${onSite.length === 1 ? site : whole})`;
};

/** Leaves nothing of an answer but a list of the pages and files it links to, if there are any. */
const onlySources = (target: string) => (tree: { children: Node[] }) => {
  const sources = new Map<string, Source>();
  for (const link of linksIn(tree.children)) {
    const href = resolveUrl(String(link.properties.href), target);
    if (!/^https?:/i.test(href)) continue;
    // Several places of a page or file are one source. With #/ or #! it is a page of its own.
    const address = href.replace(/\/?(#(?![/!]).*)?$/, "");
    const text = textOf(link).trim();
    const name = isName(text) ? text : undefined;
    const known = sources.get(address);
    if (!known || (name && !known.name)) sources.set(address, { address, href, name });
  }
  const all = [...sources.values()];
  const list: Element = {
    type: "element",
    tagName: "ul",
    properties: {},
    children: all.map((source) => ({
      type: "element",
      tagName: "a",
      properties: { href: source.href },
      children: [{ type: "text", value: labelOf(source, all) }],
    })),
  };
  tree.children = all.length > 0 ? [list] : [];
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
          className="flex min-h-7 items-center gap-1.5 rounded-pill border border-border bg-card px-2.5 py-1 font-semibold transition-colors hover:text-foreground pointer-coarse:min-h-11"
        >
          <Icon className="size-3.5 shrink-0 text-primary-text" />
          <span title={href} className="line-clamp-2 wrap-anywhere">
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
