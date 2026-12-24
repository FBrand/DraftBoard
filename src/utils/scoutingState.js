/**
 * Scouting board state — tags/rank/notes an analyst assigns while BUILDING
 * a board, not a personal opinion layered on top of one fixed consensus
 * board. Kept per-board (Consensus/Dan/Ryan — the same three identities the
 * Draft/UDFA board-switcher already uses) so each analyst's evaluations are
 * independent: switching board in ScoutingView switches which analyst's
 * ranking/notes you're viewing or building for the same player. Entries are
 * joined to the loaded rankings by name at render time (see nameMatcher.js),
 * so reloading the rankings CSV never invalidates them.
 *
 * `group` and `withinGroup` are OVERRIDES of the board's own parameters, not
 * separate fields that merely sit beside them. Everything downstream — card
 * placement on the grid, the ranked list, the info card, and the exported
 * rankings CSV that feeds the draft board and roster import — reads the
 * ranking derived from them, so editing either visibly moves the player.
 *
 * Total rank and position rank are deliberately NOT stored: boardRanking.js
 * derives both from (group, withinGroup, positional value). Two numbers read
 * off one ordering cannot contradict each other or the board, and a rank
 * cannot be duplicated — which is why typing a rank is a move (insert and
 * shift, via ScoutingView's applyOrder) rather than an assignment.
 *
 * Because the ranking is derived per board, any view that shows a rank has to
 * rank the pool under the board it's displaying — see PlayerInfoModal, which
 * re-ranks when you page between analysts.
 */
import { parseCsvLine } from './csvUtils';
import { buildNameIndex, findMatchingIndex } from './nameMatcher';
import { parseTier } from './boardRanking';
import { readEntries, writeEntries, hasEntries, openBoardEntries } from '../data/boardEntries';
import { boardById, BOARDS_COLLECTION } from './boardRegistry';
import { canEdit } from './permissions';
import { repository } from '../data/repository';
import { boardFields } from '../data/fieldNames';
import { REMARK_KINDS } from './evaluations';

// Each analyst has their own rankings file, and they are genuinely different
// boards — different players, different tiers, different order (Kevin
// Concepcion sits at 18 on consensus, 10 on Dan's, 28 on Ryan's). Switching
// board in Scouting therefore has to switch the underlying player pool too,
// not just the overlay of tags and notes laid on top of it.
//
// Which boards exist is no longer a constant here: see boardRegistry.js. A
// board is a record with an id, so an analyst can be renamed or replaced
// without the work moving.

/**
 * @returns {import('../data/types').BoardEntry}
 */
export function makeEntry(name, position, school = '', playerId = null) {
    return {
        // The player this entry is about. A name is not an identity — see
        // utils/playerRegistry.js — so the id is what joins an evaluation to
        // a player. Name/position/school stay alongside it so an entry is
        // still readable on its own, in an export or a corrupted store.
        playerId,
        // Name, position and school together are the player's identity — any
        // one differing makes him a different player (see nameMatcher). The
        // school is carried here so an entry can be told apart from a
        // namesake's at the same position.
        name, position, school, tag: null,
        // Where this analyst has placed him: a round and a tier, stored as
        // two numbers. rankings.csv fuses them into one "1.3" column, so the
        // joined form is produced on export and parsed on import — and
        // nowhere else.
        round: null,
        tier: null,
        // Position within this player's own tier. Total rank and position
        // rank are NOT stored — they're derived from group + withinGroup by
        // boardRanking.js, so they can never collide or contradict the board.
        withinGroup: null,
        athleticMatrixTotal: null, athleticMatrixPosition: null,
        updatedAt: new Date().toISOString(),
    };
}

function toIntOrNull(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = parseInt(v, 10);
    return isNaN(n) ? null : n;
}

// Bullet-list fields are JSON-encoded within their CSV field rather than
// joined on a delimiter (e.g. '|') — parseCSV splits the whole file on '\n'
// before parseCsvLine ever sees a line, so a literal separator inside one
// bullet couldn't be told apart from the list's own boundary. csvField's
// RFC-4180 quoting already escapes whatever the JSON string contains
// (commas, quotes), so this rides the existing quoting for free.
function parseListField(raw) {
    if (!raw) return [];
    try {
        const arr = JSON.parse(raw);
        return Array.isArray(arr) ? arr.filter(Boolean) : [];
    } catch {
        return [];
    }
}

export function loadState(boardId) {
    // `seeded` comes from the BOARD RECORD, not from whether its entries
    // happen to be in memory — and the difference is not academic.
    //
    // Entries are loaded per board now rather than all at once, so "no
    // entries here" no longer means "this board has none". It also means
    // "nobody has read this board yet". This branch used to return no
    // `seeded` field at all, which reads as false, which told seedBoard the
    // board had never been materialised — so opening a board whose entries
    // had not loaded rewrote all 328 of its placements from the rankings
    // file. On somebody else's board every one of those writes is refused,
    // and the queue fills with them.
    //
    // The record is the authority either way: it is what seedBoard sets when
    // it finishes, and what survives a reload. Absent means a genuinely new
    // board that has never been seeded, which is the one case that SHOULD
    // seed.
    // The two defaults differ because the evidence does. Entries present and
    // no flag means a board materialised before the flag existed — seeded.
    // Nothing present and no flag means a board nobody has ever seeded.
    if (hasEntries(boardId)) {
        return { version: 1, seeded: boardById(boardId)?.seeded ?? true, entries: readEntries(boardId) };
    }

    return { version: 1, seeded: boardById(boardId)?.seeded ?? false, entries: [] };
}

export { openBoardEntries };

/**
 * Stamps the registry id onto entries written before ids existed. Runs once
 * per board per load, against the pool that has just been resolved, so the
 * fuzzy match happens here and never again on the read path.
 */
export function attachPlayerIds(board, players) {
    const state = loadState(board);
    if (!state.entries.some(e => !e.playerId)) return false;

    const index = buildNameIndex(players);
    let changed = false;
    const entries = state.entries.map(e => {
        if (e.playerId) return e;
        const at = findMatchingIndex(e.name, index, e);
        const id = at === -1 ? null : players[at]?.id;
        if (!id) return e;
        changed = true;
        return { ...e, playerId: id };
    });

    if (changed) saveState(board, { ...state, entries });
    return changed;
}

export function saveState(boardId, state) {
    // An archived season is a record, not a workspace. Guarded HERE rather than
    // on each control, because one forgotten button is all it takes and this is
    // the single door every change goes through.
    const held = boardById(boardId);
    if (!canEdit({ kind: 'placement', ownerId: held?.ownerId, shared: !held?.authorId })) return;

    // One document per player, and only the ones that moved — see
    // data/boardEntries.js. The board-level "seeded" flag is a fact about the
    // BOARD, so it lives on the board record rather than being repeated on
    // every entry.
    writeEntries(boardId, state.entries ?? []);
    if (state.seeded && boardById(boardId) && !boardById(boardId).seeded) {
        // Through the board's own field map, or this writes `seeded` in full
        // beside the short names everything else in the document uses — and
        // then boardFields.fat would not know to read it back.
        repository.update(BOARDS_COLLECTION, boardId, boardFields.lean({ seeded: true }));
    }
}

export function parseCSV(csvText) {
    const lines = csvText
        .trim()
        .split('\n')
        .map(l => l.trim())
        .filter(l => l && !l.toLowerCase().startsWith('#') && !l.toLowerCase().startsWith('name,'));

    const entries = lines.map(line => {
        const [
            name, position, school, group, tag, withinGroup,
            athleticMatrixTotal, athleticMatrixPosition,
            strengths, weaknesses, notes, updatedAt,
        ] = parseCsvLine(line);
        return {
            name: (name ?? '').trim(),
            position: (position ?? '').trim(),
            school: (school ?? '').trim(),
            ...parseTier(group),
            tag: tag && tag.trim() ? tag.trim() : null,
            withinGroup: toIntOrNull(withinGroup),
            athleticMatrixTotal: toIntOrNull(athleticMatrixTotal),
            athleticMatrixPosition: toIntOrNull(athleticMatrixPosition),
            strengths: parseListField(strengths),
            weaknesses: parseListField(weaknesses),
            notes: parseListField(notes),
            updatedAt: updatedAt && updatedAt.trim() ? updatedAt.trim() : new Date().toISOString(),
        };
    }).filter(e => e.name);

    return { version: 1, seeded: true, entries };
}

// Board-ready export: just group,name,position.
//
// Takes the view's *effective* players (rankings with this board's rank/group
// overrides already applied, sorted by effective rank) rather than the
// overlay entries alone: the exported board is then exactly the board on
// screen, including every player the analyst never explicitly touched. An
// entries-only export silently dropped those.
