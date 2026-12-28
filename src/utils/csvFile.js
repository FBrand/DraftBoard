/**
 * The one reader of a CSV file's text: the separator settled, stray quotes made
 * harmless, and which line each row is on. Every import goes through it.
 */
import { csvField, parseCsvLine, unguarded } from './csvUtils';

/** UTF-8, or what a German Excel writes as plain "CSV". */
export function decodeText(bytes) {
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
        return new TextDecoder('windows-1252').decode(bytes);
    }
}

/** The text of a CSV file somebody chose. */
export const readCsvFile = async file => decodeText(await file.arrayBuffer());

/** The index of the quote that closes the cell opened at `from`, or -1. */
function closing(text, from) {
    for (let i = from + 1; i < text.length; i += 1) {
        if (text[i] !== '"') continue;
        if (text[i + 1] !== '"') return i;
        i += 1;
    }
    return -1;
}

/**
 * The records, with the line each starts on. A quote opens a cell only at the
 * cell's start: a nickname or an inch mark inside one is just a character, and
 * a quote nobody closes must not swallow the rest of the file.
 */
function records(text, separator) {
    const out = [];
    const unclosed = [];
    let i = 0, line = 1;
    while (i < text.length) {
        const start = line;
        const end = text.indexOf('\n', i);
        const whole = text.slice(i, end < 0 ? text.length : end);
        if (whole.trim().startsWith('#')) {
            out.push({ comment: whole, line });
            i += whole.length + 1;
            line += 1;
            continue;
        }
        const cells = [];
        let cell = '', atStart = true;
        for (;;) {
            if (atStart && text[i] === '"') {
                const close = closing(text, i);
                if (close >= 0) {
                    cell = text.slice(i + 1, close).replace(/""/g, '"');
                    line += cell.split('\n').length - 1;
                    i = close + 1;
                    atStart = false;
                    continue;
                }
                unclosed.push(line);
            }
            atStart = false;
            if (i >= text.length || text[i] === '\n') { i += 1; line += 1; break; }
            if (text[i] === separator) {
                cells.push(cell);
                cell = '';
                i += 1;
                atStart = true;
                continue;
            }
            cell += text[i];
            i += 1;
        }
        cells.push(cell);
        if (cells.some(c => c.trim())) out.push({ cells, line: start });
    }
    return { out, unclosed };
}

/**
 * @returns {{text: string, header: string[], rows: Array<{cells, line}>,
 *   problems: Array<{line, text}>, lineOf: (name: string, also?: string) => number|null}}
 *   `text` is well-formed and comma separated, whatever the file was.
 */
export function readCsv(raw) {
    const source = String(raw ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const first = source.split('\n').find(l => l.trim() && !l.trim().startsWith('#')) ?? '';
    const separator = first.includes(';') && !first.includes(',') ? ';' : ',';
    const { out, unclosed } = records(source, separator);

    const rows = out.filter(r => r.cells).map(r => ({ cells: r.cells.map(c => unguarded(c.trim())), line: r.line }));
    const header = (rows[0]?.cells ?? parseCsvLine('')).map(h => h.toLowerCase());

    const problems = unclosed.map(line => ({ line, text: 'A quote opened on this line is never closed.' }));
    rows.slice(1).forEach(({ cells, line }) => {
        if (cells.some((c, i) => c.includes('\n') && header[i] !== 'evaluation')) {
            problems.push({ line, text: 'A cell runs over several lines: look for a stray quote.' });
        }
    });

    // Name -> the lines holding it, in order; built on the first question.
    let lines = null;
    return {
        text: out.map(r => r.comment ?? r.cells.map(c => csvField(unguarded(c))).join(',')).join('\n'),
        header,
        rows,
        problems,
        /** The next line not yet asked for that holds this name, and `also` where given. */
        lineOf(name, also) {
            if (!lines) {
                lines = new Map();
                rows.forEach((row) => {
                    new Set(row.cells).forEach((value) => {
                        if (!lines.has(value)) lines.set(value, []);
                        lines.get(value).push(row);
                    });
                });
            }
            const held = lines.get(String(name).trim());
            if (!held) return null;
            const at = also === undefined ? 0 : Math.max(0, held.findIndex(r => r.cells.includes(String(also))));
            return held.splice(at, 1)[0]?.line ?? null;
        },
    };
}

/** The text as well-formed, comma separated CSV. */
export const normalisedCsv = raw => readCsv(raw).text;
