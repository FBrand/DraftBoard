import { loadState, saveState, makeEntry } from '../../src/utils/scoutingState.js';
import { buildNameIndex, findMatchingIndex } from '../../src/utils/nameMatcher.js';
import { spaceEvenly } from '../../src/utils/boardRanking.js';

/**
 * Materialises a board from the rankings file, once.
 *
 * A CSV creates the initial state and nothing more. After this runs the board
 * is self-contained: every player has a stored placement, and the file is not
 * consulted again. Editing the file later changes nothing until it is
 * imported, which is the point — a board is the analyst's, not a live view of
 * somebody else's spreadsheet.
 *
 * Placements are spaced rather than consecutive, because `withinGroup` is a
 * float: a later move lands on the midpoint between two neighbours and writes
 * one player instead of renumbering the tier.
 *
 * A `*` in the file seeds a `like` tag at the same time, so the star and the
 * tag are one mechanic rather than two that can disagree.
 */
export function seedBoard(board, players) {
    if (!players?.length) return false;

    // A pool in which NOBODY is placed is not a board, it is a pool that
    // arrived without its rankings file.
    //
    // loadFiles skips the fetch for a board whose record says seeded, and
    // poolFromEntries deliberately carries no group, so a board whose record
    // claims seeded while its entries are missing — because they were never
    // written, or because the store refused to hand them over — assembles a
    // full cast with not one tier among them. Seeding from that writes a
    // placement of null, null for all 328 of them: it destroys nothing that
    // was there, and creates 328 documents that say nothing, on a shared
    // board, once per page load.
    //
    // No analyst has ever produced a board where nobody is placed, so there
    // is no legitimate reading of this to protect. Refusing costs a board
    // that genuinely has no tiers its seeding, which is the same nothing it
    // would have got.
    if (players.every(p => p.round == null)) return false;
    const state = loadState(board);
    if (state.seeded) return false;

    const entries = [...state.entries];
    const byId = new Map();
    entries.forEach((e, i) => { if (e.playerId) byId.set(e.playerId, i); });
    const index = buildNameIndex(entries);
    const seenPerTier = new Map();

    players.forEach(p => {
        const key = `${p.round}.${p.tier}`;
        const nth = seenPerTier.get(key) ?? 0;
        seenPerTier.set(key, nth + 1);

        const placement = {
            round: p.round ?? null,
            tier: p.tier ?? null,
            // Unplaced players get no order either — there is nothing to be
            // in order of until somebody tiers them.
            withinGroup: p.round == null ? null : spaceEvenly(nth),
        };

        let at = p.id != null && byId.has(p.id) ? byId.get(p.id) : -1;
        if (at === -1) at = findMatchingIndex(p.name, index, p);

        if (at !== -1) {
            entries[at] = {
                ...entries[at],
                playerId: entries[at].playerId ?? p.id ?? null,
                ...placement,
                tag: entries[at].tag ?? (p.isFavorite ? 'like' : null),
            };
        } else {
            const created = {
                ...makeEntry(p.name, p.position, p.school, p.id ?? null),
                ...placement,
                tag: p.isFavorite ? 'like' : null,
            };
            entries.push(created);
            index.push(...buildNameIndex([created]).map(e => ({ ...e, index: entries.length - 1 })));
            if (p.id != null) byId.set(p.id, entries.length - 1);
        }
    });

    saveState(board, { version: 1, seeded: true, entries });
    return true;
}
