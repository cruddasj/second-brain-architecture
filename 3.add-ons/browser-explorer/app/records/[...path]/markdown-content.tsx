import { readerDates } from "../../reader-dates";
import { Fragment, useMemo, type ReactNode } from "react";
import { decodeHTMLStrict } from "entities";
import type { MarkedToken, Token, Tokens } from "marked";
import { headingText, parseMarkdown, type ReaderHeading } from "../../markdown-parser";
import Link from "../../explorer-link";
import { appPath, basePath } from "../../../offline/paths.mjs";
import ReaderImage from "./reader-image";

export {
  headingDefinition,
  headingOutline,
  headingSlug,
  parseMarkdown,
  uniqueHeadingId,
  type Heading,
} from "../../markdown-parser";

type ResolveLink = (href: string) => string | undefined;
type MetadataItem = {
  description: Token[];
  metadata: { label: string; value: Token[] }[];
};
type MetadataKind = "state" | "event";

const metadataFormats = {
  state: {
    marker: /^\[state:[^\]]+\]\s*(.*)$/,
    field: /^(Effective|Last confirmed|Source|Transaction):\s*(.+)$/i,
    label: "Fact metadata",
  },
  event: {
    marker: /^\[event:[^\]]+\]\s*(.*)$/,
    field: /^(Date|Source|Transaction):\s*(.+)$/i,
    label: "Event metadata",
  },
};

// Strip reader-specific prefixes without losing reference links or formatting.
function withoutPrefix(tokens: Token[], length: number) {
  const [first, ...rest] = tokens;
  if (first?.type !== "text") return tokens;
  const text = first.text.slice(length);
  return text ? [{ ...first, text }, ...rest] : rest;
}

function metadataItem(item: Tokens.ListItem, kind: MetadataKind): MetadataItem | null {
  const format = metadataFormats[kind];
  const [description, fields] = item.tokens;
  if (item.tokens.length !== 2 || description.type !== "text" || !description.tokens || fields.type !== "list") return null;
  const match = description.text.match(format.marker);
  if (!match) return null;
  const metadata = [];
  for (const child of fields.items as Tokens.ListItem[]) {
    const [line] = child.tokens;
    if (child.tokens.length !== 1 || line.type !== "text" || !line.tokens) return null;
    const field = line.text.match(format.field);
    if (!field) return null;
    metadata.push({ label: field[1], value: withoutPrefix(line.tokens, field[0].length - field[2].length) });
  }
  return { description: withoutPrefix(description.tokens, match[0].length - match[1].length), metadata };
}

export default function MarkdownContent({
  markdown,
  resolveImage,
  resolveLink = (href) =>
    /^(https?:\/\/|mailto:|#)/i.test(href) ? href : undefined,
}: {
  markdown: string;
  resolveLink?: ResolveLink;
  resolveImage?: ResolveLink;
}) {
  const blocks = useMemo(() => parseMarkdown(markdown), [markdown]);

  function renderMetadataList(list: Tokens.List, kind: MetadataKind, key: number) {
    const items = !list.ordered
      ? list.items.map((item) => metadataItem(item, kind))
      : [];
    if (
      !items.length ||
      !items.every((item): item is MetadataItem => item !== null)
    )
      return null;

    return (
      <div className={`${kind}-list`} key={key}>
        {items.map((item, itemIndex) => (
          <section className={`${kind}-item`} key={itemIndex}>
            <p>{render(item.description)}</p>
            <div className={`${kind}-metadata-wrap`}>
              <table aria-label={metadataFormats[kind].label}>
                <tbody>
                  {item.metadata.map((field) => (
                    <tr key={field.label}>
                      <th scope="row">{field.label}</th>
                      <td>{render(field.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
    );
  }

  function renderList(list: Tokens.List, key: number) {
    const metadataList =
      renderMetadataList(list, "state", key) ??
      renderMetadataList(list, "event", key);
    if (metadataList) return metadataList;

    const ListTag = list.ordered ? "ol" : "ul";
    return (
      <ListTag key={key} start={list.start === "" || list.start === 1 ? undefined : list.start}>
        {list.items.map((item, index) => (
          <li className={item.task ? "task-list-item" : undefined} key={index}>
            {render(item.tokens)}
          </li>
        ))}
      </ListTag>
    );
  }

  function quote(block: Tokens.Blockquote) {
    const [first, ...rest] = block.tokens;
    const marker = first?.type === "paragraph" && first.text.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(?:\n|$)/i);
    if (!marker || !first.tokens) return <blockquote>{render(block.tokens)}</blockquote>;
    const kind = marker[1].toLowerCase();
    const body = withoutPrefix(first.tokens, marker[0].length);
    return (
      <blockquote data-alert={kind}>
        <strong className="alert-title">{kind[0].toUpperCase() + kind.slice(1)}</strong>
        {body.length > 0 && <p>{render(body)}</p>}
        {render(rest)}
      </blockquote>
    );
  }

  function cells(row: Tokens.TableCell[]) {
    return row.map((cell, index) => {
      const Tag = cell.header ? "th" : "td";
      return <Tag key={index} style={{ textAlign: cell.align ?? undefined }}>{render(cell.tokens)}</Tag>;
    });
  }

  function render(tokens: Token[]): ReactNode {
    const [first, second, ...rest] = tokens;
    if (first?.type === "checkbox" && second?.type === "text") {
      return <>
        <label className="task-list-label">
          <input type="checkbox" checked={first.checked} disabled />
          <span>{render([second])}</span>
        </label>
        {render(rest)}
      </>;
    }
    return tokens.map((token, index) => <Fragment key={index}>{element(token as MarkedToken, index)}</Fragment>);
  }

  function element(token: MarkedToken, index: number): ReactNode {
    switch (token.type) {
      case "heading": {
        const block = token as ReaderHeading;
        const Heading = `h${block.level}` as keyof React.JSX.IntrinsicElements;
        return (
          <Heading id={block.id}>
            {render(block.tokens)}
            <a className="heading-permalink" href={`#${block.id}`} aria-label={`Link to ${headingText(block.text)}`}>
              <span aria-hidden="true">#</span>
            </a>
          </Heading>
        );
      }
      case "paragraph": return <p>{render(token.tokens)}</p>;
      case "blockquote": return quote(token);
      case "hr": return <hr />;
      case "br": return <br />;
      case "code": return <pre data-language={token.lang || undefined}><code>{token.text}</code></pre>;
      case "codespan": return <code>{token.text}</code>;
      case "list": return renderList(token, index);
      case "checkbox": return <input type="checkbox" checked={token.checked} disabled />;
      case "table": return (
        <div className="markdown-table-wrap">
          <table>
            <thead><tr>{cells(token.header)}</tr></thead>
            <tbody>{token.rows.map((row, i) => <tr key={i}>{cells(row)}</tr>)}</tbody>
          </table>
        </div>
      );
      case "em": case "strong": case "del": {
        const Tag = token.type;
        return <Tag>{render(token.tokens)}</Tag>;
      }
      case "link": {
        const href = resolveLink(token.autolink ? token.href : decodeHTMLStrict(token.href));
        const label = render(token.tokens);
        if (!href) return token.href.startsWith("[[") ? <span title="Unresolved or ambiguous note link">{label}</span> : label;
        const title = token.title ? decodeHTMLStrict(token.title) : undefined;
        if (href.startsWith(appPath("/record/?file="))) {
          return <Link href={href.slice(basePath.length)} prefetch={false} title={title}>{label}</Link>;
        }
        return <a href={href} title={title} rel="noreferrer">{label}</a>;
      }
      case "image": return <ReaderImage key={token.href} image={token} source={resolveImage?.(token.href)} />;
      case "text": return token.tokens ? render(token.tokens) : readerDates(decodeHTMLStrict(token.text));
      case "escape": return token.text;
      case "html": return /^\s*<!--/.test(token.raw) ? null : token.raw;
      default: return null;
    }
  }

  return <div className="markdown-content">{render(blocks)}</div>;
}
