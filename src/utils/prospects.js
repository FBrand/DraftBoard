/**
 * Players added in the app, and taking one out of a season or back in.
 *
 * A player is a registry record; which seasons rank him is marked on it
 * (utils/seasonPlayers). Removing him also files him, by id, in the season's
 * removed list, so "restore" has something to restore from.
 */
import { byId, createPlayer } from './playerRegistry';
import { normalisedCsv } from './csvFile';
import { ensureAllPlayers, markSeason, leaveSeason } from './seasonPlayers';
import { readHidden, removeHidden, writeHidden } from '../data/prospectStore';
import { viewedSeason } from './seasons';
import { parseRemarksCell, splitRecords, BOARD_CSV_COLUMNS } from './boardCsv';
import { parseCsvLine } from './csvUtils';

// Read at call time, never cached: it changes when somebody switches season.
const seasonId = () => viewedSeason()?.id ?? null;

/** A player as a board's pool carries him before anybody has placed him. */
export function toPoolPlayer(p) {
    return {
        name: p.name,
        position: p.position,
        school: p.school ?? '',
        round: null,
        tier: null,
        isFavorite: false,
        overallRank: null,
        drafted: false,
        draftedByUs: false,
    };
}

/** A new player, in this season's pool with its class year. */
export function addProspect({ name, position, school }) {
    if (!seasonId()) return;
    const id = createPlayer({
        name: String(name).trim(),
        position: String(position ?? '').trim().toUpperCase(),
        school: String(school ?? '').trim(),
        draftYear: viewedSeason()?.year,
    });
    markSeason([id], seasonId(), { cast: true });
    return id;
}

export function deletePlayer({ id }) {
    if (!id || !seasonId()) return;
    removeFrom(id, seasonId());
}

function removeFrom(id, season) {
    leaveSeason(id, season);
    writeHidden(season, id);
}

/** Takes players out of seasons' pools: `removed` is season -> {id}. */
export async function removeFromSeasons(removed) {
    if (!Object.keys(removed ?? {}).length) return;
    await ensureAllPlayers();
    Object.entries(removed).forEach(([season, list]) => list.forEach(({ id }) => removeFrom(id, season)));
}

/** Puts known players into this season's pool, back again if they were removed. */
export function restorePlayers(ids) {
    if (!seasonId()) return;
    markSeason(ids, seasonId(), { cast: true });
    const removed = new Set(readHidden(seasonId()));
    ids.filter(id => removed.has(id)).forEach(id => removeHidden(seasonId(), id));
}

/**
 * The ids removed from this season. Entries from before ids name nobody, and
 * restoring them would only delete them.
 */
export function hiddenPlayers() {
    return readHidden(seasonId()).filter(id => byId(id));
}

export function withoutRemoved(players) {
    const removed = new Set(hiddenPlayers());
    return players.filter(p => !removed.has(p.id));
}

export const CSV_COLUMNS = BOARD_CSV_COLUMNS;

export const CSV_TEMPLATE = `${CSV_COLUMNS.join(',')}\n`;

export function parseProspectCSV(text) {
    // Split on records rather than lines, and parse cells properly: the
    // evaluation cell holds several lines inside one quoted field, and a
    // player's name may contain a comma. Splitting on "," and "\n" turned
    // both into gibberish.
    let records = splitRecords(normalisedCsv(text).split('\n'))
        .filter(l => l.trim() && !l.trim().startsWith('#'));
    // Columns go by the header. Without one, somebody typed it: no id column.
    const header = records.length ? parseCsvLine(records[0]).map(h => h.trim().toLowerCase()) : [];
    const named = header.includes('name');
    const columns = named
        ? header.map(h => CSV_COLUMNS.find(c => c.toLowerCase() === h) ?? h)
        : CSV_COLUMNS.filter(c => c !== 'id');
    if (named) records = records.slice(1);

    return records.map(record => {
        const cells = parseCsvLine(record);
        const row = Object.fromEntries(columns.map((col, i) => [col, (cells[i] ?? '').trim()]));
        CSV_COLUMNS.forEach(col => { row[col] ??= ''; });

        // Remarks arrive as one cell and are split back into the three lists
        // the verification step and the board entry already speak.
        const remarks = parseRemarksCell(row.evaluation);
        row.strengths = remarks.filter(r => r.kind === 'strength').map(r => r.text);
        row.weaknesses = remarks.filter(r => r.kind === 'weakness').map(r => r.text);
        row.notes = remarks.filter(r => r.kind === 'note').map(r => r.text);
        // Beside a round, the rank is his order inside that tier, as the export
        // writes it. Read as a total rank, it would move him out of the round.
        const order = Number.parseFloat(row.rank);
        if (row.round && Number.isFinite(order)) {
            row.withinGroup = order;
            row.rank = '';
        }
        return row;
    }).filter(r => r.name);
}
