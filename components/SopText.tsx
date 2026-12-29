import type { ReactNode } from "react";

/** A small Markdown reader for SOP text: headings, paragraphs, lists, tables, bold and links. No raw HTML. */
export interface SopSection { title: string; body: string[] }

/** Each "# Heading" starts a section; anything before the first one is the introduction. */
export function splitSections(md: string): { intro: string[]; sections: SopSection[] } {
  const intro: string[] = [];
  const sections: SopSection[] = [];
  for (const line of md.split(/\r?\n/)) {
    const h = line.match(/^#\s+(.*)/);
    if (h) sections.push({ title: h[1].trim(), body: [] });
    else (sections.length ? sections[sections.length - 1].body : intro).push(line);
  }
  return { intro, sections };
}

function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|https?:\/\/[^\s)]+[^\s).,;])/g).map((p, i) =>
    p.startsWith("**") && p.endsWith("**") ? <b key={i}>{p.slice(2, -2)}</b>
      : /^https?:\/\//.test(p) ? <a key={i} href={p} target="_blank" rel="noopener noreferrer">{p}</a>
      : p,
  );
}

const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
const BULLET = /^\s*[-*]\s+/, NUMBER = /^\s*\d+[.)]\s+/;

export function SopBlocks({ lines }: { lines: string[] }) {
  const out: ReactNode[] = [];
  let i = 0;
  const take = (test: RegExp) => {
    const got: string[] = [];
    while (i < lines.length && test.test(lines[i])) got.push(lines[i++]);
    return got;
  };
  while (i < lines.length) {
    const line = lines[i], key = i;
    const h = line.match(/^#{2,}\s+(.*)/);
    if (!line.trim()) i++;
    else if (h) { out.push(<h4 key={key}>{inline(h[1])}</h4>); i++; }
    else if (BULLET.test(line)) out.push(<ul key={key}>{take(BULLET).map((l, n) => <li key={n}>{inline(l.replace(BULLET, ""))}</li>)}</ul>);
    else if (NUMBER.test(line)) out.push(<ol key={key}>{take(NUMBER).map((l, n) => <li key={n}>{inline(l.replace(NUMBER, ""))}</li>)}</ol>);
    else if (line.trim().startsWith("|")) {
      const [head, ...rest] = take(/^\s*\|/).filter((l) => !/^[\s|:-]+$/.test(l)).map(cells);
      out.push(
        <div key={key} className="sop-table"><table>
          <thead><tr>{head.map((c, n) => <th key={n}>{inline(c)}</th>)}</tr></thead>
          <tbody>{rest.map((r, n) => <tr key={n}>{r.map((c, m) => <td key={m}>{inline(c)}</td>)}</tr>)}</tbody>
        </table></div>,
      );
    } else { out.push(<p key={key}>{inline(line)}</p>); i++; }
  }
  return <>{out}</>;
}
