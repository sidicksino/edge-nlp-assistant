import type { ReactNode } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";

/**
 * A small Markdown renderer for answers, written here so the app needs no extra
 * package and never renders raw HTML from the model.
 *
 * Blocks: paragraphs, "- " / "* " lists, "1." lists, "#" headings.
 * Inline: **bold**, *italic*, `code`, [text](url), and bare links / emails,
 * which open in the user's browser or mail app.
 */

const open = (url: string) => openUrl(url).catch(() => window.open(url, "_blank"));

type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "ul" | "ol"; items: string[]; start: number }
  | { kind: "h"; text: string };

function toBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let current: Block | null = null;
  const flush = () => {
    if (current) blocks.push(current);
    current = null;
  };
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
    const heading = /^\s*#{1,6}\s+(.*)$/.exec(line);
    if (!line.trim()) {
      flush();
    } else if (heading) {
      flush();
      blocks.push({ kind: "h", text: heading[1] });
    } else if (bullet) {
      if (current?.kind !== "ul") {
        flush();
        current = { kind: "ul", items: [], start: 1 };
      }
      current.items.push(bullet[1]);
    } else if (numbered) {
      if (current?.kind !== "ol") {
        flush();
        current = { kind: "ol", items: [], start: Number(numbered[1]) || 1 };
      }
      current.items.push(numbered[2]);
    } else if ((current?.kind === "ul" || current?.kind === "ol") && /^\s{2,}/.test(raw)) {
      current.items[current.items.length - 1] += " " + line.trim(); // wrapped list item
    } else {
      if (current?.kind !== "p") {
        flush();
        current = { kind: "p", lines: [] };
      }
      current.lines.push(line);
    }
  }
  flush();
  return blocks;
}

// One pattern for every inline piece; the first group that matches decides what it is.
const INLINE =
  /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)|\*\*([^*\n]+?)\*\*|(?<![\w*])\*([^*\n]+?)\*(?![\w*])|`([^`\n]+)`|(https?:\/\/[^\s<>()]*[^\s<>().,;:!?'"*])|(www\.[^\s<>()]*[^\s<>().,;:!?'"*])|([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g;

function Link({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
        open(href);
      }}
      title={href.replace(/^mailto:/, "")}
      className="font-medium text-brand underline decoration-brand/40 underline-offset-2 transition hover:decoration-brand"
    >
      {children}
    </a>
  );
}

function inline(text: string, key = "i"): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let n = 0;
  for (const m of text.matchAll(INLINE)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    const k = `${key}-${n++}`;
    const [, linkText, linkUrl, bold, italic, code, url, www, email] = m;
    if (linkUrl) out.push(<Link key={k} href={linkUrl}>{inline(linkText, k)}</Link>);
    else if (bold) out.push(<strong key={k} className="font-semibold text-foreground">{inline(bold, k)}</strong>);
    else if (italic) out.push(<em key={k}>{inline(italic, k)}</em>);
    else if (code) out.push(<code key={k} className="rounded bg-secondary px-1 py-0.5 font-mono text-[0.88em]">{code}</code>);
    else if (url) out.push(<Link key={k} href={url}>{url}</Link>);
    else if (www) out.push(<Link key={k} href={`https://${www}`}>{www}</Link>);
    else if (email) out.push(<Link key={k} href={`mailto:${email}`}>{email}</Link>);
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ text }: { text: string }) {
  return (
    <>
      {toBlocks(text).map((b, i) => {
        if (b.kind === "h")
          return <p key={i} className="mt-3 font-semibold text-foreground first:mt-0">{inline(b.text, `h${i}`)}</p>;
        if (b.kind === "p")
          return (
            <p key={i} className="mt-3 first:mt-0">
              {b.lines.map((l, j) => (
                <span key={j}>
                  {j > 0 && <br />}
                  {inline(l, `p${i}-${j}`)}
                </span>
              ))}
            </p>
          );
        const List = b.kind === "ul" ? "ul" : "ol";
        return (
          <List
            key={i}
            start={b.kind === "ol" ? b.start : undefined}
            className={`mt-2 space-y-1 pl-5 first:mt-0 ${b.kind === "ul" ? "list-disc marker:text-brand/70" : "list-decimal marker:text-muted-foreground"}`}
          >
            {b.items.map((item, j) => (
              <li key={j} className="pl-1">{inline(item, `l${i}-${j}`)}</li>
            ))}
          </List>
        );
      })}
    </>
  );
}
