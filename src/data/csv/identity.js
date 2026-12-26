/**
 * Which rows of the files are one player. The rules are in
 * docs/PLAN-CSV-2026-12-25.md, "Who is the same player". Nothing here may
 * depend on the order of the files or of their lines.
 */
import { normalizeString, plainName } from '../../utils/nameMatcher';
import { canonicalPosition, compatiblePositions, samePosition, COVERS } from '../../utils/positionTaxonomy';
import { derivedId } from '../../utils/ids';

const known = position => !!COVERS[canonicalPosition(position)];
const majorOf = position => canonicalPosition(position).split('.')[0];

const grouped = (items, key) => {
    const out = new Map();
    items.forEach(item => {
        const k = key(item);
        if (!out.has(k)) out.set(k, []);
        out.get(k).push(item);
    });
    return [...out].sort(([a], [b]) => (a < b ? -1 : 1));
};

/**
 * @param {Array<{name, school, position, id, year, file, line}>} rows `year` is a
 *   draft year the row states, or null.
 * @param {object} [options]
 * @param {Array<[string, string]>} [options.pairs] the compatible positions
 * @returns {{players: Array<{id, rows}>, problems: Array<{file, line, text}>}}
 */
export function identify(rows, { pairs } = {}) {
    const positionsClash = (a, b) => known(a) && known(b)
        && !samePosition(a, b) && !compatiblePositions(a, b, pairs);
    const yearsClash = (a, b) => !!a && !!b && a !== b;
    const linked = (a, b) => !positionsClash(a.position, b.position) && !yearsClash(a.year, b.year);

    const yearsOf = list => [...new Set(list.map(r => r.year).filter(Boolean))].sort();
    /** Some row agrees on the position and none states another year. */
    const fits = (player, list) => !yearsOf(player.rows).some(y => yearsOf(list).some(z => y !== z))
        && player.rows.some(a => list.some(b => !positionsClash(a.position, b.position)));

    /** Linked rows are one set, through as many steps as it takes. */
    function components(list) {
        const left = new Set(list);
        const out = [];
        for (const seed of list) {
            if (!left.delete(seed)) continue;
            const set = [seed];
            for (let i = 0; i < set.length; i += 1) {
                left.forEach((other) => {
                    if (linked(set[i], other)) { left.delete(other); set.push(other); }
                });
            }
            out.push(set);
        }
        return out;
    }

    /** Two stated years are two players, whatever links them. */
    function sets(list) {
        const saying = list.filter(r => known(r.position));
        const years = yearsOf(saying);
        if (years.length < 2) return components(saying);
        const byYear = years.map(y => saying.filter(r => r.year === y));
        const loose = [];
        saying.filter(r => !r.year).forEach((row) => {
            const hits = byYear.filter(set => set.some(other => other.year && linked(other, row)));
            if (hits.length === 1) hits[0].push(row);
            else loose.push(row);
        });
        return [...byYear, loose].flatMap(components);
    }

    /** The players the rows of one name and school make, beside those that have an id. */
    function make(list, anchors, school) {
        const made = [];
        for (const set of sets(list)) {
            const hits = anchors.filter(a => fits(a, set));
            if (hits.length === 1) hits[0].rows.push(...set);
            else made.push({ school, rows: set, unsure: hits.length > 1 });
        }
        const players = [...anchors, ...made];
        const extra = new Map();
        list.filter(r => !known(r.position)).forEach((row) => {
            const hits = players.filter(p => !yearsOf(p.rows).some(y => yearsClash(y, row.year)));
            if (hits.length === 1) { hits[0].rows.push(row); return; }
            const key = `${hits.length ? 'either' : 'alone'} ${hits.length ? '' : row.year ?? ''}`;
            if (!extra.has(key)) extra.set(key, { school, rows: [], unsure: hits.length > 1, marker: '?' });
            extra.get(key).rows.push(row);
        });
        return [...made, ...extra.values()];
    }

    const withId = grouped(rows.filter(r => r.id), r => r.id)
        .map(([id, list]) => ({ id, rows: [...list] }));
    const has = (player, key, school) => player.rows.some(r => plainName(r.name) === key
        && (school === null || normalizeString(r.school) === school));

    const players = [...withId];
    const open = rows.filter(r => !r.id);
    const schooled = open.filter(r => normalizeString(r.school));
    for (const [, list] of grouped(schooled, r => `${plainName(r.name)}|${normalizeString(r.school)}`)) {
        const key = plainName(list[0].name), school = normalizeString(list[0].school);
        players.push(...make(list, withId.filter(p => has(p, key, school)), school));
    }

    // Rows without a school come last, and each is judged against the same players.
    const before = players.map(p => ({ player: p, rows: [...p.rows] }));
    const unschooled = open.filter(r => !normalizeString(r.school));
    for (const [key, list] of grouped(unschooled, r => plainName(r.name))) {
        const named = before.filter(b => has(b, key, null));
        const rest = [];
        const unsure = [];
        list.forEach((row) => {
            const hits = named.filter(b => (known(row.position)
                ? fits(b, [row])
                : !yearsOf(b.rows).some(y => yearsClash(y, row.year))));
            if (hits.length === 1) hits[0].player.rows.push(row);
            else (hits.length ? unsure : rest).push(row);
        });
        players.push(...make(rest, [], ''));
        players.push(...make(unsure, [], '').map(p => ({ ...p, unsure: true, marker: '?' })));
    }

    // Ids. Whatever separates players of one name and school goes into each of them.
    const keyOf = p => `${plainName(p.rows[0].name)}|${p.school}`;
    const crowd = new Map();
    players.forEach((p) => {
        new Set(p.rows.map(r => `${plainName(r.name)}|${normalizeString(r.school)}`))
            .forEach(k => crowd.set(k, (crowd.get(k) ?? 0) + 1));
    });
    const taken = new Set(withId.map(p => p.id));
    players.filter(p => !p.id).forEach((p) => {
        const majors = [...new Set(p.rows.filter(r => known(r.position)).map(r => majorOf(r.position)))].sort();
        const apart = crowd.get(keyOf(p)) > 1 ? `|${majors.join('+')}@${yearsOf(p.rows).join('+')}${p.marker ?? ''}` : '';
        let id = derivedId('p', keyOf(p) + apart);
        for (let n = 2; taken.has(id); n += 1) id = derivedId('p', `${keyOf(p)}${apart}#${n}`);
        taken.add(id);
        p.id = id;
    });

    const first = list => [...list].sort((a, b) => (a.file === b.file ? a.line - b.line : a.file < b.file ? -1 : 1))[0];
    const problems = [];
    players.forEach((p) => {
        if (p.unsure) {
            const row = first(p.rows);
            problems.push({ file: row.file, line: row.line, text: `${row.name} could be one of several players of that name. Add the school, the position or the id.` });
        }
        for (const [, list] of grouped(p.rows, r => r.file)) {
            if (list.length < 2) continue;
            const [, again] = [...list].sort((a, b) => a.line - b.line);
            const used = /picks|udfa/.test(again.file) ? 'last' : 'first';
            problems.push({ file: again.file, line: again.line, text: `${again.name} is in this file twice. The ${used} line is used.` });
        }
    });

    return { players: players.map(p => ({ id: p.id, rows: p.rows })), problems };
}
