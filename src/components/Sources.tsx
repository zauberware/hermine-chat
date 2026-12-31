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

/** In a text. The endings of documents are no domains. */
const DOMAIN =
  /\S\.(?!(pdf|docx?|xlsx?|pptx?|od[pst]|txt|csv|rtf)\b)\p{L}{2,}/iu;

/** The AI often only writes a number as the text of a link, or an address, maybe of another page. */
const isName = (text: string) =>
  /\p{L}/u.test(text) &&
  !/^(https?:|www\.)/i.test(text) &&
  (/\s/.test(text) || !DOMAIN.test(text));

const nameOf = (address: string) => {
  const name = isFile(address)
    ? address.replace(/^.*\/|\?.*$/g, "")
    : // Without what is in front of an @, it could look like the domain.
      address.replace(/^https?:\/*([^/?#]*@)?(www\.)?/i, "");
  try {
    return decodeURIComponent(name);
  } catch {
    // Not in UTF-8.
    return name;
  }
};

/** The domain, or the name of a file. */
const siteOf = (address: string) =>
  nameOf(isFile(address) ? address : address.replace(/^(https?:\/*[^/?#]*).*/i, "$1"));

type Source = { address: string; href: string; name?: string };

/** With the name of another source, or a domain in it, it also says where it leads. */
const labelOf = ({ address, name }: Source, sources: Source[]) => {
  const whole = nameOf(address);
  if (!name) return whole;
  const known = name.toLowerCase();
  const twins = sources.filter((other) => other.name?.toLowerCase() === known);
  if (twins.length === 1 && !DOMAIN.test(name)) return name;
  const site = siteOf(address);
  const onSite = twins.filter((twin) => siteOf(twin.address) === site);
  const place = onSite.length === 1 ? site : whole;
  const isSaid = [known, ...known.split(/[\s()]+/)].includes(place.toLowerCase());
  return isSaid ? name : `${name} (${place})`;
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
  const labels = all.map((source) => labelOf(source, all));
  const list: Element = {
    type: "element",
    tagName: "ul",
    properties: {},
    children: all.map(({ href }, index) => {
      const label = labels[index];
      // Such as files with the same name.
      const before = labels.slice(0, index).filter((other) => other === label);
      const value = before.length ? `${label} (${before.length + 1})` : label;
      return {
        type: "element",
        tagName: "a",
        properties: { href },
        children: [{ type: "text", value }],
      };
    }),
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
      <li title={href} className="max-w-full">
        <Link
          href={href!}
          className="flex min-h-7 items-center gap-1.5 rounded-pill border border-border bg-card px-2.5 py-1 font-semibold transition-colors hover:text-foreground pointer-coarse:min-h-11"
        >
          <Icon className="size-3.5 shrink-0 text-primary-text" />
          <span className="line-clamp-4 wrap-anywhere">{children}</span>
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
