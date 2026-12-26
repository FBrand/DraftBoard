/**
 * The data files made into the documents the app reads: the same collections
 * and field names the shared store holds. Reads nothing, writes nowhere.
 *
 * Loaded on demand by the adapter: the readers used here import the player
 * registry, which leads back to the backends.
 */
import { readCsv } from '../../utils/csvFile';
import { identify } from './identity';
import layouts from '../../../seed-data/depth_chart_rows.json';
import { boardsFromFolder } from '../../utils/boardFolder';
import { parseRankings } from '../../utils/dataParser';
import { parseNamedRows } from '../../utils/boardCsv';
import { parseRosterList, placeRoster } from '../../utils/rosterList';
import { parseUdfaList } from '../../utils/udfaList';
import { deserializeDraftState } from '../../utils/sessionSerializer';
import { parseAcquisition } from '../../utils/draftPhase';
import { spaceEvenly } from '../../utils/boardRanking';
import { makeSlot } from '../../utils/rosterState';
import {
    canonicalPosition, defaultLineup, COVERS, DEFENSE_SPOTS, OFFENSE_SPOTS, DEFAULT_COMPATIBLE, DEFAULT_GROUPS,
} from '../../utils/positionTaxonomy';
import { ATHLETIC_MATRIX_URL_KEY, safeHttpUrl } from '../../utils/appLinks';
import { DEFAULT_ROUND_SIZES, TEAM_CONFIG } from '../../constants';
import { boardFields, entryFields, playerFields, rowFields, seasonFields, slotFields } from '../fieldNames';

const CHARTS = { rosterState: 'roster', fa_state_v1: 'roster_predraft' };
const SPECIAL = ['P', 'K', 'LS'];
const UDFA_PICK = 'UDFA';

const stemOf = path => path.split('/').pop().replace(/\.csv$/i, '');
const slugOf = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const listIn = text => String(text ?? '').split(/[\s,;]+/).filter(Boolean);
const num = (v) => {
    const n = parseInt(String(v ?? '').trim(), 10);
    return Number.isFinite(n) ? n : null;
};
const known = position => !!COVERS[canonicalPosition(position)];
const seasonId = year => `s_${year}`;
const stamp = year => `${year}-01-01T00:00:00.000Z`;

/** What a path in the folder is, or null. */
function kindOf(path) {
    const settings = /^(?:(\d{4})\/)?(settings|lineup|compatible)\.csv$/i.exec(path);
    if (settings) return { kind: settings[2].toLowerCase(), year: settings[1] ? Number(settings[1]) : null };
    const found = /^(\d{4})\/(.+)$/.exec(path);
    if (!found) return null;
    const year = Number(found[1]), rest = found[2].toLowerCase();
    if (/^boards\/[^/]+\.csv$/.test(rest)) return { kind: 'board', year };
    if (rest === 'roster.csv') return { kind: 'chart', year, stage: 'rosterState', owner: null };
    if (rest === 'fa_candidates.csv') return { kind: 'chart', year, stage: 'fa_state_v1', owner: null };
    if (/^rosters\/[^/]+\.csv$/.test(rest)) return { kind: 'chart', year, stage: 'rosterState', owner: stemOf(found[2]) };
    if (/^free_agency\/[^/]+\.csv$/.test(rest)) return { kind: 'chart', year, stage: 'fa_state_v1', owner: stemOf(found[2]) };
    if (rest === 'picks.csv') return { kind: 'picks', year };
    if (/^udfa[^/]*\.csv$/.test(rest)) return { kind: 'udfa', year };
    if (rest === 'players.csv') return { kind: 'players', year };
    return null;
}

/** Within a season the picks know best, then the charts, then the facts file, then the boards. */
const RANK = { picks: 0, udfa: 1, roster: 2, fa: 3, players: 4, board: 5 };
/** Whose word a base position is taken from (SPEC §12.1: a board keeps its own reading). */
const BASE = { consensus: 0, board: 1, roster: 2, fa: 3, picks: 4, udfa: 5, players: 6 };

/** The settings files: what goes into the settings document, the round sizes and the compatible positions. */
function readSettings(read, problem) {
    const app = {};
    const sizes = new Map();
    let pairs = DEFAULT_COMPATIBLE;
    for (const file of read.filter(f => f.kind === 'settings')) {
        for (const { cells, line } of file.csv.rows.slice(1)) {
            const [key = '', ...rest] = cells;
            const value = rest.filter(Boolean).join(' ');
            const name = key.toLowerCase();
            if (name === 'roundsizes') {
                const list = listIn(value).map(Number).filter(n => n > 0);
                if (list.length) sizes.set(file.year, list);
            } else if (file.year) {
                problem(file.path, line, `${key} can only be set for all seasons, in the top folder.`);
            } else if (name === 'columnorder') {
                app.column_order_v1 = JSON.stringify(listIn(value).map(v => v.toUpperCase()));
            } else if (name === 'positionvalue') {
                app.position_value_v1 = JSON.stringify(listIn(value).map(v => v.toUpperCase()));
            } else if (name === 'matrixurl') {
                const url = safeHttpUrl(value);
                if (url) app[ATHLETIC_MATRIX_URL_KEY] = url;
                else problem(file.path, line, 'Not a web address.');
            } else {
                problem(file.path, line, `${key} is not a setting.`);
            }
        }
    }
    for (const file of read.filter(f => f.kind === 'compatible')) {
        const list = parseNamedRows(file.csv.text.replace(/^[^\n]*/, 'name,other'), ['name', 'other'])
            .map(r => [r.name.toUpperCase(), r.other.toUpperCase()]).filter(([a, b]) => a && b);
        if (list.length) { pairs = list; app.position_compatible_v1 = JSON.stringify(list); }
    }
    for (const file of read.filter(f => f.kind === 'lineup')) {
        const table = defaultLineup(DEFAULT_GROUPS);
        parseNamedRows(file.csv.text, ['name', 'spots']).forEach((r) => {
            table[r.name.toUpperCase()] = listIn(r.spots).map(v => v.toUpperCase());
        });
        app.position_lineup_v1 = JSON.stringify(table);
    }
    return { app, sizes, pairs };
}

/** Every row of every data file, in one shape. */
function readRows(read, problem) {
    const rows = [];
    const add = (file, source, row) => {
        // The picks come sorted by number, so the number tells two lines of one name apart.
        const line = file.csv.lineOf(row.name, row.pickNumber);
        const entry = {
            ...row,
            id: String(row.id ?? '').trim() || null,
            name: String(row.name ?? '').trim(),
            position: String(row.position ?? '').trim().toUpperCase(),
            school: String(row.school ?? '').trim(),
            year: row.year ?? null,
            season: file.year,
            file: file.path,
            line,
            source,
        };
        rows.push(entry);
        return entry;
    };

    for (const file of read.filter(f => f.kind && !['settings', 'lineup', 'compatible'].includes(f.kind))) {
        if (!file.csv.header.includes('name')) {
            problem(file.path, 1, 'No "name" column in the first line.');
            continue;
        }
        file.csv.problems.forEach(p => problem(file.path, p.line, p.text));
        const nameAt = file.csv.header.indexOf('name');
        file.csv.rows.slice(1).filter(r => !r.cells[nameAt] && r.cells.some(Boolean))
            .forEach(r => problem(file.path, r.line, 'A row without a name.'));

        if (file.kind === 'board') {
            const inTier = new Map();
            file.entries = parseRankings(file.csv.text).map((p) => {
                const tier = `${p.round}.${p.tier}`;
                const nth = inTier.get(tier) ?? 0;
                inTier.set(tier, nth + 1);
                return add(file, 'board', { ...p, withinGroup: p.round == null ? null : spaceEvenly(nth) });
            });
        } else if (file.kind === 'chart') {
            file.entries = parseRosterList(file.csv.text).map((r) => {
                const arrived = parseAcquisition(`x:${r.arrival}`, file.year).facts;
                const earlier = /^\d{1,2}(\/\d+)?$/.test(r.arrival.trim());
                return add(file, file.stage === 'rosterState' ? 'roster' : 'fa', {
                    ...r, arrived, year: num(r.draftYear) ?? (earlier ? arrived.draftYear : null),
                });
            });
        } else if (file.kind === 'picks') {
            const draft = deserializeDraftState(file.csv.text);
            file.ourPicksLeft = draft.ourPicksLeft;
            file.entries = draft.draftedPlayers.map(p => add(file, 'picks', {
                ...p, id: p.playerId, year: file.year,
            }));
        } else if (file.kind === 'udfa') {
            file.entries = parseUdfaList(file.csv.text).map(r => add(file, 'udfa', { ...r, year: file.year }));
        } else {
            file.entries = parseNamedRows(file.csv.text,
                ['id', 'name', 'position', 'school', 'draftYear', 'draftRound', 'draftPick', 'team'])
                .map(r => add(file, 'players', { ...r, year: num(r.draftYear) }));
        }
    }
    return rows;
}

const best = (list, rank) => [...list].sort((a, b) => b.season - a.season
    || rank(a) - rank(b) || (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line));
const first = (list, value) => {
    for (const row of list) {
        const v = value(row);
        if (v !== undefined && v !== null && v !== '') return v;
    }
    return null;
};
const baseRank = r => (r.source === 'board'
    ? (stemOf(r.file).replace(/^rankings_/i, '').toLowerCase() === 'consensus' ? BASE.consensus : BASE.board)
    : BASE[r.source]);

/** What the rows of each player add up to, by id. */
function playerRecords(found, read, sizesOf) {
    const records = new Map();
    // Where a season has a pick or signing file, it alone says who was drafted or
    // signed that year: a chart's "UDFA" says how he came, not when.
    const seasonsWith = kind => new Set(read.filter(f => f.kind === kind && f.entries).map(f => f.year));
    const drafted = seasonsWith('picks');
    const signed = seasonsWith('udfa');

    // The facts file adds to players the other files name; it makes none.
    for (const { id, rows: mine } of found.players.filter(p => p.rows.some(r => r.source !== 'players'))) {
        const ranked = best(mine, r => RANK[r.source]);
        const based = best(mine, baseRank);
        // Listed twice in the picks, the later line stands, as when the app reads the file.
        const picks = ranked.filter(r => r.source === 'picks' || r.source === 'udfa')
            .sort((a, b) => b.season - a.season || RANK[a.source] - RANK[b.source] || b.line - a.line);
        const pick = picks[0] ?? null;
        const charted = ranked.filter(r => r.source === 'roster' || r.source === 'fa');

        const n = pick && pick.source === 'picks' ? Number(pick.pickNumber) : NaN;
        const ends = pick ? sizesOf(pick.season).reduce((all, size) => [...all, (all[all.length - 1] ?? 0) + size], []) : [];
        const numbered = Number.isFinite(n) && n > 0 && n <= ends[ends.length - 1];
        const stated = first(ranked, r => r.year) ?? first(ranked, r => r.arrived?.draftYear);
        const boardYear = first(best(mine.filter(r => r.source === 'board'), () => 0), r => r.season);
        // A free-agency candidate is not yet anybody's: that list names the club
        // only where nothing else does.
        const others = ranked.filter(r => !picks.includes(r));
        const team = first([...picks, ...others.filter(r => r.source !== 'fa'), ...others.filter(r => r.source === 'fa')], (r) => {
            if (r.source === 'picks' || r.source === 'udfa') return r.team && r.team !== '-' ? r.team : null;
            if (r.source === 'roster' || r.source === 'fa') return TEAM_CONFIG.abbreviation;
            return r.team;
        });

        const record = {
            name: based[0].name,
            position: first(based, r => (known(r.position) ? r.position : null)) ?? first(based, r => r.position) ?? '',
            school: first(ranked, r => r.school) ?? '',
            draftYear: pick ? pick.season : stated ?? boardYear,
            draftPick: pick ? (numbered ? n : null) : num(first(ranked, r => r.draftPick)),
            draftRound: pick
                ? (numbered ? ends.findIndex(end => n <= end) + 1 : null)
                : num(first(ranked, r => r.draftRound)) ?? first(charted, r => r.arrived?.draftRound),
            isUdfa: pick ? !numbered
                : first(ranked, r => (r.draftPick ? false : r.arrived?.isUdfa)),
            team: team ? String(team).toUpperCase() : null,
            previousTeam: first(ranked, r => r.previousTeam)?.toUpperCase() ?? null,
            athleticMatrixTotal: num(first(ranked, r => r.matrixTotal ?? r.athleticMatrixTotal)),
            athleticMatrixPosition: num(first(ranked, r => r.matrixPosition ?? r.athleticMatrixPosition)),
            usedIn: [...new Set(mine.map(r => seasonId(r.season)))].sort(),
            inPools: [...new Set(mine.filter(r => r.source === 'board').map(r => seasonId(r.season)))].sort(),
        };
        if (!picks.some(r => r.season === record.draftYear)) {
            if (drafted.has(record.draftYear)) Object.assign(record, { draftPick: null, draftRound: null, isUdfa: null });
            else if (signed.has(record.draftYear)) record.isUdfa = null;
        }
        const at = Date.parse(stamp(Math.min(...mine.map(r => r.season))));
        Object.keys(record).forEach((k) => {
            if (record[k] === null || (Array.isArray(record[k]) && !record[k].length)) delete record[k];
        });
        records.set(id, record);
        record.at = at;
    }
    return records;
}

/** The boards of one season, their entries, and what their authors wrote. */
function writeBoards(year, inSeason, { put, problem, author, records, remarks }) {
    const boardFiles = inSeason.filter(f => f.kind === 'board');
    const bySlug = new Map();
    const folder = {};
    boardFiles.forEach((file) => {
        const name = `${stemOf(file.path).replace(/^rankings_/i, '')}.csv`;
        const slug = slugOf(name.slice(0, -4));
        if (bySlug.has(slug)) problem(file.path, null, `A second board of this name; ${bySlug.get(slug).path} is used.`);
        else { bySlug.set(slug, file); folder[name] = file.csv.text; }
    });
    const cast = [...new Set(boardFiles.flatMap(f => f.entries.map(r => r.pid)))].sort();

    boardsFromFolder(folder).forEach((board, order) => {
        const file = bySlug.get(board.slug);
        // The consensus board has the id a rollover gives it (seasonChange.js).
        const boardId = board.shared ? `b_consensus_${seasonId(year)}` : `b_${year}_${board.slug}`;
        const authorId = board.shared ? null : author(board.label);
        put('boards', boardId, boardFields.lean({
            slug: board.slug, label: board.label, authorId, ownerId: null, seasonId: seasonId(year), order,
            createdAt: stamp(year), seeded: true, entriesStampedAt: Date.parse(stamp(year)),
            ...(authorId ? { visibility: 'public' } : {}),
        }));
        const own = new Map();
        file.entries.forEach((r) => { if (!own.has(r.pid)) own.set(r.pid, r); });
        cast.forEach((pid) => {
            const mine = own.get(pid);
            const entry = {
                position: (mine && known(mine.position) ? mine.position : records.get(pid).position) || null,
                round: mine?.round ?? null,
                tier: mine?.tier ?? null,
                withinGroup: mine?.withinGroup ?? null,
                tag: mine?.tag ?? (mine?.isFavorite ? 'like' : null),
                updatedAt: Date.parse(stamp(year)),
            };
            Object.keys(entry).forEach((k) => { if (entry[k] === null) delete entry[k]; });
            put(`boards/${boardId}/entries`, pid, entryFields.lean(entry));

            if (!mine?.remarks?.length) return;
            if (!authorId) {
                problem(file.path, mine.line, `Remarks on ${mine.name}: the consensus board has no author, so they are not shown.`);
                return;
            }
            const key = `${pid} ${authorId}`;
            if (!remarks.has(key)) remarks.set(key, { pid, authorId, doc: {}, n: 0 });
            const said = remarks.get(key);
            mine.remarks.forEach((r) => {
                said.n += 1;
                const kind = { strength: 's', weakness: 'w', note: 'n' }[r.kind] ?? 'n';
                ((said.doc[seasonId(year)] ??= {})[kind] ??= [])
                    .push({ n: said.n, t: r.text, a: Date.parse(stamp(year)) + said.n });
            });
        });
    });
}

/** The official charts of one season, and the experts' own. */
function writeCharts(year, inSeason, { put, problem, author }) {
    const chartFiles = inSeason.filter(f => f.kind === 'chart');
    const taken = new Set();
    chartFiles.forEach((file) => {
        const scope = file.owner ? author(file.owner) : 'official';
        const key = `${file.stage} ${scope}`;
        if (taken.has(key)) { problem(file.path, null, 'A second chart of this name is ignored.'); return; }
        taken.add(key);
        const base = `seasons/${seasonId(year)}/charts/${file.stage}/scopes/${scope}`;
        const { positionConfig, depthChart, reserve, cuts } = chartOf(file, layouts[CHARTS[file.stage]]);

        let order = 0;
        const row = (id, label, slots53, phase) => {
            put(`${base}/rows`, id, {
                order: order++,
                ...rowFields.lean({
                    label, slots53, phase,
                    slots: slots(depthChart[id]),
                }),
            });
        };
        ['offense', 'defense'].forEach(phase => positionConfig[phase]
            .forEach(chip => row(chip.id, chip.label, chip.slots53, phase)));
        SPECIAL.forEach(id => row(id, id, 1, null));
        if (reserve.length) put(`${base}/bands`, 'reserve', { s: slots(reserve) });
        if (cuts.length) put(`${base}/bands`, 'cuts', { s: slots(cuts) });
        put(`${base}/bands`, 'meta', { v: 1 });
        if (file.owner) {
            put(`seasons/${seasonId(year)}/chart_access`, `${file.stage}_${scope}`, { v: 'public', o: scope });
        }
    });
}

/** Where the season's draft stands. */
function writeDraftState(year, inSeason, { put }) {
    const picked = inSeason.filter(f => f.kind === 'picks');
    picked.forEach((file) => {
        const numbers = file.entries.map(r => Number(r.pickNumber)).filter(Number.isFinite);
        put('draft_state', seasonId(year), {
            value: {
                currentPick: Math.max(0, ...numbers) + 1,
                ourPicksLeft: file.ourPicksLeft,
            },
        });
    });
}

/**
 * @param {Record<string, string>} files path in the data folder -> text
 * @returns {{collections: object, problems: Array<{file, line, text}>, seen: Map<string, {file, line}>}}
 *   `seen` is one place each player is named in, by id.
 */
export function compile(files) {
    const problems = [];
    const problem = (file, line, text) => problems.push({ file, line, text });
    const collections = {};
    const put = (path, id, doc) => { (collections[path] ??= {})[id] = doc; };

    const paths = Object.keys(files).filter(p => /\.csv$/i.test(p)).sort();
    const read = paths.map(path => ({ path, ...kindOf(path), csv: readCsv(files[path]) }));
    read.filter(f => !f.kind).forEach(f => problem(f.path, null, 'Not a file the app reads.'));

    const { app, sizes, pairs } = readSettings(read, problem);
    if (Object.keys(app).length) put('settings', 'app', app);

    const rows = readRows(read, problem);
    const found = identify(rows, { pairs });
    problems.push(...found.problems);
    found.players.forEach(p => p.rows.forEach((r) => { r.pid = p.id; }));

    const years = [...new Set(read.filter(f => f.kind && f.year).map(f => f.year))].sort();
    const newest = years[years.length - 1];
    const sizesOf = year => sizes.get(year) ?? sizes.get(null) ?? DEFAULT_ROUND_SIZES;
    years.forEach((year) => {
        put('seasons', seasonId(year), seasonFields.lean({
            year, status: year === newest ? 'current' : 'open', seeded: true, marked: true, createdAt: stamp(year),
            ...(sizes.size ? { roundSizes: sizesOf(year) } : {}),
        }));
    });
    if (newest) {
        put('settings', 'show', { s: seasonId(newest), f: seasonId(years[0]), by: 'csv', at: stamp(newest) });
    }

    const records = playerRecords(found, read, sizesOf);
    records.forEach(({ at, ...record }, id) => put('players', id, playerFields.lean({ ...record, createdAt: at, updatedAt: at })));

    const author = (name) => {
        const slug = slugOf(name);
        const id = `a_${slug}`;
        if (!collections.authors?.[id]) {
            const label = name.charAt(0).toUpperCase() + name.slice(1);
            put('authors', id, { n: label });
            put('author_names', id, { n: label });
        }
        return id;
    };
    const remarks = new Map();
    for (const year of years) {
        const inSeason = read.filter(f => f.year === year && f.entries);
        const context = { put, problem, author, records, remarks };
        writeBoards(year, inSeason, context);
        writeCharts(year, inSeason, context);
        writeDraftState(year, inSeason, context);
    }
    remarks.forEach(({ pid, authorId, doc }) => put(`evaluations/${pid}/remarks`, authorId, doc));

    const seen = new Map(found.players.map(p => [p.id, best(p.rows, baseRank)[0]]));
    return { collections, problems, seen };
}

/** A row's slots as stored: every gap a null. */
const slots = list => Array.from(list ?? [], x => (x ? slotFields.lean(x) : null));

/** A chart file on the standard rows, plus the rows and places the file needs beyond them. */
function chartOf(file, standard) {
    const layout = structuredClone(standard);
    const all = () => [...layout.offense, ...layout.defense];
    const on53 = new Map();
    file.entries.forEach((r) => {
        const spot = r.spot.trim().toUpperCase();
        if (!spot || r.zone === 'ir' || r.zone === 'cut' || SPECIAL.includes(spot)) return;
        if (!all().some(row => row.label.toUpperCase() === spot)) {
            const side = DEFENSE_SPOTS.includes(spot) ? 'defense'
                : OFFENSE_SPOTS.includes(spot) ? 'offense'
                    : (COVERS[canonicalPosition(spot)] ?? []).some(s => DEFENSE_SPOTS.includes(s)) ? 'defense' : 'offense';
            layout[side].push({ id: `${side === 'offense' ? 'O' : 'D'}-${spot}-0`, label: spot, slots53: 2 });
        }
        if (r.zone === '53') on53.set(spot, (on53.get(spot) ?? 0) + 1);
    });
    on53.forEach((used, spot) => {
        const same = all().filter(row => row.label.toUpperCase() === spot);
        const more = used - same.reduce((sum, row) => sum + row.slots53, 0);
        if (more > 0) same[0].slots53 += more;
    });
    return placeRoster(layout, file.entries.map(r => ({
        spot: r.spot, slot: makeSlot(r.name, r.zone, r.arrival || null, r.pid),
    })));
}
