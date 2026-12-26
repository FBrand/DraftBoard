/** A data file's text: the separator settled, and which line each row is on. */
import { csvField, parseCsvLine } from '../../utils/csvUtils';

/** Records with the line each starts on; a quoted cell may run over several. */
function records(text) {
    const out = [];
    let current = '', start = 0, open = false;
    text.split(/\r?\n/).forEach((line, i) => {
        if (!current) start = i + 1;
        current = current ? `${current}\n${line}` : line;
        if ((line.match(/"/g) || []).length % 2 === 1) open = !open;
        if (!open) {
            if (current.trim()) out.push({ text: current, line: start });
            current = '';
        }
    });
    if (current.trim()) out.push({ text: current, line: start });
    return out;
}

const isComment = record => record.text.trim().startsWith('#');

/**
 * @returns {{text: string, header: string[], lineOf: (name: string) => number|null}}
 *   `text` is comma separated, whatever the file used.
 */
export function readCsv(raw) {
    let list = records(String(raw ?? '').replace(/^\uFEFF/, ''));
    const first = list.find(r => !isComment(r))?.text ?? '';
    const separator = first.includes(';') && !first.includes(',') ? ';' : ',';
    if (separator === ';') {
        list = list.map(r => (isComment(r) ? r
            : { ...r, text: parseCsvLine(r.text, ';').map(csvField).join(',') }));
    }
    const header = parseCsvLine(list.find(r => !isComment(r))?.text ?? '').map(h => h.trim().toLowerCase());

    const rows = list.filter(r => !isComment(r)).map(r => ({ cells: parseCsvLine(r.text).map(c => c.trim()), line: r.line }));
    // Name -> the lines holding it, in order; built on the first question.
    let lines = null;
    return {
        text: list.map(r => r.text).join('\n'),
        header,
        rows,
        /** The next line not yet asked for that holds this name. */
        lineOf(name) {
            if (!lines) {
                lines = new Map();
                rows.forEach((r) => {
                    new Set(r.cells).forEach((cell) => {
                        if (!lines.has(cell)) lines.set(cell, []);
                        lines.get(cell).push(r.line);
                    });
                });
            }
            return lines.get(String(name).trim())?.shift() ?? null;
        },
    };
}
