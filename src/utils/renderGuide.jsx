/** The Markdown the user guide uses, as React elements. */
import React from 'react';

// Inline: `code`, **bold**, *italic*. Split rather than replaced into HTML, so
// nothing here can inject markup — the guide is ours, but this is one less
// thing to be careful about.
const INLINE = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;

function inline(text, keyBase) {
    return text.split(INLINE).filter(Boolean).map((part, i) => {
        const key = `${keyBase}-${i}`;
        if (part.startsWith('`') && part.endsWith('`')) return <code key={key}>{part.slice(1, -1)}</code>;
        if (part.startsWith('**') && part.endsWith('**')) return <strong key={key}>{part.slice(2, -2)}</strong>;
        if (part.startsWith('*') && part.endsWith('*')) return <em key={key}>{part.slice(1, -1)}</em>;
        return <React.Fragment key={key}>{part}</React.Fragment>;
    });
}

export function render(markdown) {
    const lines = String(markdown ?? '').split('\n');
    const out = [];
    let list = null;
    let table = null;
    let fence = null;
    // The guide wraps its lines, so a paragraph or a bullet is several of them.
    let para = null;

    const flush = () => {
        if (para) { out.push(<p key={`pg${out.length}`}>{inline(para.join(' '), `pg${out.length}`)}</p>); para = null; }
        if (list) {
            out.push(<ul key={`ul${out.length}`}>{list.map((item, i) => <li key={i}>{inline(item.join(' '), `li${i}`)}</li>)}</ul>);
            list = null;
        }
        if (table) {
            const [head, ...body] = table;
            out.push(
                <table key={`t${out.length}`} className="help-table">
                    <thead><tr>{head.map((c, i) => <th key={i}>{inline(c, `th${i}`)}</th>)}</tr></thead>
                    <tbody>{body.map((row, r) => (
                        <tr key={r}>{row.map((c, i) => <td key={i}>{inline(c, `td${r}-${i}`)}</td>)}</tr>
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
            if (list || para) flush();
            (table ??= []).push(cells);
            return;
        }
        if (table) flush();

        if (!line.trim()) { flush(); return; }
        if (/^---+$/.test(line.trim())) { flush(); out.push(<hr key={`h${n}`} />); return; }

        const heading = line.match(/^(#{1,4})\s+(.*)$/);
        if (heading) {
            flush();
            const Tag = `h${heading[1].length}`;
            out.push(<Tag key={`hd${n}`}>{inline(heading[2], `hd${n}`)}</Tag>);
            return;
        }

        const bullet = line.match(/^\s*[-*]\s+(.*)$/);
        if (bullet) {
            if (para) flush();
            (list ??= []).push([bullet[1]]);
            return;
        }

        // An indented line continues the bullet above it.
        if (list && /^\s/.test(line)) { list[list.length - 1].push(line.trim()); return; }
        if (list) flush();
        (para ??= []).push(line.trim());
    });

    flush();
    if (fence !== null) out.push(<pre key="pend"><code>{fence.join('\n')}</code></pre>);
    return out;
}
