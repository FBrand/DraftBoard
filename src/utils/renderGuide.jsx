/** The Markdown the user guide uses, as React elements. */
import React from 'react';

// Inline: `code`, **bold**, *italic*, [text](#id). Split rather than replaced into
// HTML, so nothing here can inject markup — the guide is ours, but this is one
// less thing to be careful about.
const INLINE = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\(#[a-z0-9-]+\))/g;
const LINK = /^\[([^\]]+)\]\(#([a-z0-9-]+)\)$/;

function inline(text, keyBase, onLink) {
    return text.split(INLINE).filter(Boolean).map((part, i) => {
        const key = `${keyBase}-${i}`;
        if (part.startsWith('`') && part.endsWith('`')) return <code key={key}>{part.slice(1, -1)}</code>;
        if (part.startsWith('**') && part.endsWith('**')) return <strong key={key}>{part.slice(2, -2)}</strong>;
        if (part.startsWith('*') && part.endsWith('*')) return <em key={key}>{part.slice(1, -1)}</em>;
        const link = LINK.exec(part);
        if (link) {
            return (
                <a key={key} href={`#${link[2]}`} onClick={(e) => { e.preventDefault(); onLink?.(link[2]); }}>
                    {link[1]}
                </a>
            );
        }
        return <React.Fragment key={key}>{part}</React.Fragment>;
    });
}

/** A heading's text, and the id a link names it by. */
export const heading = (text) => {
    const [, title, id] = /^(.*?)(?:\s*\{#([a-z0-9-]+)\})?$/.exec(text);
    return { title, id };
};

export function render(markdown, { onLink } = {}) {
    const lines = String(markdown ?? '').split('\n');
    const out = [];
    // A list is bulleted or numbered; a numbered step may have bullets of its own.
    let list = null;
    let table = null;
    let quote = null;
    let fence = null;
    // The guide wraps its lines, so a paragraph or a bullet is several of them.
    let para = null;

    const words = (parts, key) => inline(parts.join(' '), key, onLink);
    const flush = () => {
        const n = out.length;
        if (para) { out.push(<p key={`pg${n}`}>{words(para, `pg${n}`)}</p>); para = null; }
        if (quote) { out.push(<blockquote key={`q${n}`} className="help-warning">{words(quote, `q${n}`)}</blockquote>); quote = null; }
        if (list) {
            const Tag = list.numbered ? 'ol' : 'ul';
            out.push(
                <Tag key={`ul${n}`}>{list.items.map((item, i) => (
                    <li key={i}>
                        {words(item.text, `li${n}-${i}`)}
                        {item.under.length > 0 && <ul>{item.under.map((u, j) => <li key={j}>{words(u, `un${n}-${i}-${j}`)}</li>)}</ul>}
                    </li>
                ))}</Tag>,
            );
            list = null;
        }
        if (table) {
            const [head, ...body] = table;
            out.push(
                <table key={`t${n}`} className="help-table">
                    <thead><tr>{head.map((c, i) => <th key={i}>{inline(c, `th${i}`, onLink)}</th>)}</tr></thead>
                    <tbody>{body.map((row, r) => (
                        <tr key={r}>{row.map((c, i) => <td key={i}>{inline(c, `td${r}-${i}`, onLink)}</td>)}</tr>
                    ))}</tbody>
                </table>,
            );
            table = null;
        }
    };

    lines.forEach((raw, n) => {
        const line = raw.trimEnd();

        if (line.trim().startsWith('```')) {
            if (fence === null) { flush(); fence = []; }
            else { out.push(<pre key={`p${n}`}><code>{fence.join('\n')}</code></pre>); fence = null; }
            return;
        }
        if (fence !== null) { fence.push(raw); return; }

        // A table row, but not the `|---|---|` separator under the header.
        if (line.startsWith('|') && line.endsWith('|')) {
            const cells = line.slice(1, -1).split('|').map(c => c.trim());
            if (cells.every(c => /^:?-{2,}:?$/.test(c))) return;
            if (list || para || quote) flush();
            (table ??= []).push(cells);
            return;
        }
        if (table) flush();

        if (!line.trim()) { flush(); return; }
        if (/^---+$/.test(line.trim())) { flush(); out.push(<hr key={`h${n}`} />); return; }

        const titled = line.match(/^(#{1,4})\s+(.*)$/);
        if (titled) {
            flush();
            const Tag = `h${titled[1].length}`;
            const { title, id } = heading(titled[2]);
            out.push(<Tag key={`hd${n}`} id={id && `help-${id}`}>{inline(title, `hd${n}`, onLink)}</Tag>);
            return;
        }

        if (line.startsWith('>')) {
            if (list || para) flush();
            (quote ??= []).push(line.replace(/^>\s?/, ''));
            return;
        }
        if (quote) flush();

        const step = line.match(/^\d+\.\s+(.*)$/);
        const bullet = line.match(/^(\s*)[-*]\s+(.*)$/);
        if (step) {
            if (para || (list && !list.numbered)) flush();
            (list ??= { numbered: true, items: [] }).items.push({ text: [step[1]], under: [] });
            return;
        }
        if (bullet) {
            if (para) flush();
            if (list?.numbered && bullet[1]) { list.items.at(-1).under.push([bullet[2]]); return; }
            if (list?.numbered) flush();
            (list ??= { numbered: false, items: [] }).items.push({ text: [bullet[2]], under: [] });
            return;
        }

        // An indented line continues the bullet above it.
        if (list && /^\s/.test(line)) {
            const item = list.items.at(-1);
            (item.under.at(-1) ?? item.text).push(line.trim());
            return;
        }
        if (list) flush();
        (para ??= []).push(line.trim());
    });

    flush();
    if (fence !== null) out.push(<pre key="pend"><code>{fence.join('\n')}</code></pre>);
    return out;
}
