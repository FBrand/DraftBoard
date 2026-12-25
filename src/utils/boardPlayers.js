/**
 * The Draft and UDFA pool, laid out as the selected board has it.
 *
 * The pool says who is in the class; the board says where each sits and what
 * position this analyst reads him at. Players the board holds that the pool
 * lacks are added, so a prospect added in the app appears in the Draft too.
 */
import { canEdit } from './permissions';
import { boardById, boardBySlug } from './boardRegistry';
import { loadState as loadBoardState, saveState } from './scoutingState';
import { buildNameIndex, findMatchingIndex } from './nameMatcher';
import { rankBoard } from './boardRanking';
import { byId } from './playerRegistry';
import { seasonCast, removedFrom } from './seasonPlayers';

const unplaced = p => ({ ...p, round: null, tier: null, overallRank: null, positionRank: null });

export function resolveBoardPlayers(players, boardSlug, {
    getBoard = boardBySlug,
    loadState = loadBoardState,
    getRecord = byId,
    getCast = seasonCast,
} = {}) {
    const board = getBoard(boardSlug);
    if (!board) return players;
    const { entries } = loadState(board.id);
    const ids = new Set(players.map(p => p.id));
    const cast = getCast(board.seasonId).filter(p => !ids.has(p.id));
    if (cast.length) players = [...players, ...cast.map(p => ({ ...p, drafted: false }))];
    // Nothing read yet, or nothing on it: a board with no entries of its own
    // still shows everybody, unplaced.
    if (!entries?.length) return players.map(unplaced);

    const byPlayer = new Map(entries.filter(e => e.playerId).map(e => [e.playerId, e]));
    const index = buildNameIndex(entries);
    const used = new Set();
    const entryFor = (name, player) => {
        let entry = player?.id ? byPlayer.get(player.id) : null;
        if (!entry) {
            const at = findMatchingIndex(name, index, player);
            // An entry with another id is another player, whatever he is called.
            const named = at !== -1 ? entries[at] : null;
            entry = named && !(player?.id && named.playerId) ? named : null;
        }
        if (!entry) return { cleared: true, round: null, tier: null };
        used.add(entry);
        return entry;
    };

    // Matched first, so the entries nobody in the pool claims are known.
    // (Cast members with no entry come out unplaced.)
    players.forEach(p => entryFor(p.name, p));
    const added = entries.filter(e => !used.has(e) && e.name
        && !removedFrom(getRecord(e.playerId), board.seasonId)).map(e => ({
        id: e.playerId ?? null,
        name: e.name,
        position: e.position || getRecord(e.playerId)?.position || '',
        school: e.school || getRecord(e.playerId)?.school || '',
        drafted: false,
    }));

    return rankBoard([...players, ...added].map(unplaced), entryFor);
}

export function mayPlace(boardId) {
    const board = boardById(boardId);
    return !!board && canEdit({ kind: 'placement', ownerId: board.ownerId, shared: !board.authorId });
}

/** Records that this board reads him at another position than his own. */
export function readOnBoard(boardId, player, position) {
    if (!player.id || !mayPlace(boardId)) return;
    const state = loadBoardState(boardId);
    const entries = [...state.entries];
    const at = entries.findIndex(e => e.playerId === player.id);
    if (at !== -1) entries[at] = { ...entries[at], position };
    else entries.push({ playerId: player.id, name: player.name, position, round: null, tier: null });
    saveState(boardId, { ...state, entries });
}

/**
 * Saves a card dropped on the Draft board to that board's entry: round, tier,
 * column and order. It used to live in the screen's state and vanish.
 */
export function placeOnBoard(boardId, player, target) {
    const round = target?.round ?? null;
    if (round == null || !mayPlace(boardId)) return;
    const tier = target.tier ?? null;

    const state = loadBoardState(boardId);
    const entries = [...state.entries];
    const same = p => e => (p.id && e.playerId === p.id) || (!p.id && e.name === p.name);
    const at = entries.findIndex(same(player));
    const held = at !== -1 ? entries[at] : { playerId: player.id ?? null, name: player.name };

    // Same column: keep the alignment ("WR.Z" is still a WR).
    const column = String(player.position ?? '').split('.', 1)[0];
    const position = target.position && target.position !== column ? target.position : player.position;

    // Order within the cell: ahead of the man he was dropped on, else last.
    const cell = entries
        .filter(e => e !== held && e.round === round && (e.tier ?? null) === tier && e.withinGroup != null)
        .sort((a, b) => a.withinGroup - b.withinGroup);
    let withinGroup = (cell.at(-1)?.withinGroup ?? 0) + 1;
    const before = target.before ? cell.findIndex(same(target.before)) : -1;
    if (before !== -1) {
        const next = cell[before].withinGroup;
        withinGroup = (next + (cell[before - 1]?.withinGroup ?? next - 1)) / 2;
    }

    const moved = { ...held, round, tier, position, withinGroup, cleared: false };
    if (at !== -1) entries[at] = moved;
    else entries.push(moved);
    saveState(boardId, { ...state, entries });
}
