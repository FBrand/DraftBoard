import { useEffect, useMemo, useState } from 'react';
import { openProspects } from '../data/prospectStore';
import { openStages } from '../data/stageStore';
import { openBoardEntries } from '../data/boardEntries';
// One derivation of "who is in this class", shared with the draft — which
// used to parse the rankings CSV instead and rendered nothing the day the
// CSVs stopped being deployed. See data/boardPool.js.
import {
    castFromEntries as poolFromEntries,
    boardFromEntries,
} from '../data/boardPool';
import { openDepthCharts } from '../data/depthChartStore';
import { openSetup } from '../utils/seasonInit';
import { withoutRemoved } from '../utils/prospects';
import { identityKey } from '../utils/nameMatcher';
import { openRegistry, byId } from '../utils/playerRegistry';
import { seasonCast } from '../utils/seasonPlayers';


import { openBoards, listBoards, viewedSeason } from '../utils/boardRegistry';
import { openEvaluations } from '../utils/evaluations';


/**
 * A board's pool comes from its ENTRIES. Nothing fetches a rankings file.
 *
 * `loadFiles()` used to fetch and parse one per board. It already skipped a
 * seeded board — the entries are a superset and carry the player id — so on a
 * seeded project it fetched nothing and existed for the first run. There is no
 * first run in the app any more: a local store is filled from the snapshot the
 * seeder built, and a shared one is seeded from outside before anybody signs in.
 *
 * So the app reads what is there. A text file shipped alongside it is not a
 * source of truth it gets to consult.
 */

/**
 * A player is the same across boards by his id. The name is what an entry from
 * before ids has left.
 */
const keyOf = (p) => p.id ?? identityKey(p.name, p.position);

/**
 * Every player any board knows about, in consensus order first so the biggest
 * file sets the baseline ordering and the others contribute their extras.
 */
function unionOfFiles(files) {
    const seen = new Map();
    Object.values(files).forEach(file => {
        (file ?? []).forEach(p => {
            const key = keyOf(p);
            if (!seen.has(key)) seen.set(key, p);
        });
    });
    return [...seen.values()];
}


/**
 * Which boards' entries to read at boot.
 *
 * Every board holds an entry per player — 328 each here, four boards, 1,312
 * documents — and only Scouting ever looks at more than one of them at a
 * time. On the free tier that is most of a page load's read budget spent on
 * three boards nobody has opened.
 *
 * Scouting asks for all of them (see its own note about the info card paging
 * between analysts' takes). Everything else takes the active board alone,
 * which is enough because of what the OTHER consumers actually need:
 *
 *   - the pool, which a seeded board rebuilds from its own entries;
 *   - nothing else: every entry carries the player id.
 *
 * Both are satisfied by one board, because seedBoard materialises a placement
 * for every player in the union rather than only the ones a file ranked — so
 * any single seeded board carries the whole cast.
 */
function boardsToOpen(all) {
    const boards = listBoards(null, { all: true });
    if (all) return boards.map(b => b.id);
    const slug = (() => {
        try { return new URLSearchParams(window.location.search).get('board') ?? ''; }
        catch { return ''; }
    })();
    const active = boards.find(b => b.slug === slug) ?? boards[0];
    return active ? [active.id] : [];
}

function loadPools({ allBoards = false } = {}) {
    return openBoards()
        .then(() => Promise.all([openRegistry(), openEvaluations(), openStages(viewedSeason()?.id ?? null), openProspects(viewedSeason()?.id ?? null), openBoardEntries(boardsToOpen(allBoards)), openDepthCharts(viewedSeason()?.id ?? null), openSetup(viewedSeason()?.id ?? null)]))
        .then(() => {
        // Each board's pool, from its own entries. Every entry carries the
        // player id, so nothing here matches a name.
        const files = Object.fromEntries(listBoards(null, { all: true }).map((b) => {
            const fromEntries = poolFromEntries(b.id);
            return [b.id, fromEntries.length ? fromEntries : null];
        }));
        const placements = Object.fromEntries(
            listBoards(null, { all: true }).map(b => [b.id, boardFromEntries(b.id)])
        );
        // Somebody removed from the season is on no board of it.
        const union = withoutRemoved(unionOfFiles(files));
        // The season's cast, so a board with nothing placed still lists it.
        const listed = new Set(union.map(p => p.id));
        seasonCast(viewedSeason()?.id).forEach((p) => {
            if (!listed.has(p.id)) union.push(p);
        });
        const ids = union.map(p => p.id ?? null);

        // Matrix scores used to have a store of their own. Now that every
        // player has a record to hang facts on, they move onto it — here,
        // because this is the first moment the records exist to move them to.

        // School and the draft outcome are in no rankings file, so they are
        // seeded onto the records here. AWAITED, unlike before: the pool is
        // built from those records on the very next line, and seeding after
        // the fact meant the first load produced a pool with no schools at
        // all — which is what made "group by school" put every player in
        // unmatched. It is one fetch of a file the browser then caches.
        // The shipped facts file used to be applied here. It is the seeder's
        // now — a player arrives with his school and his draft outcome already
        // on him, because the snapshot was built from the same file. An app that
        // re-applies it is an app deciding what a player is from a text file it
        // happens to ship, which is the whole class of thing being removed.
        return Promise.resolve({ files, placements, union, ids });
    })
        .then(({ files, placements, union, ids }) => {
        // Facts come off the record, not out of the rankings file, which
        // carries an ordering and nothing else. School in particular: it is
        // seeded onto the record (see playerFacts.js) and was never copied
        // onto the pool, so anything reading player.school saw nothing —
        // grouping the board by school put all 328 players in "unmatched",
        // and the card had no school to show for anyone in the class.
        //
        // The pool's own value wins where it has one: a correction made in the
        // app is on the player object already.
        const everyone = union.map((p, i) => {
            if (!ids[i]) return p;
            const record = byId(ids[i]);
            return {
                ...p,
                id: record?.id ?? ids[i],
                school: p.school || record?.school || '',
                athleticMatrixTotal: p.athleticMatrixTotal ?? record?.athleticMatrixTotal ?? null,
                athleticMatrixPosition: p.athleticMatrixPosition ?? record?.athleticMatrixPosition ?? null,
            };
        });

        // Two names that are one merged record are one player.
        for (let i = everyone.length - 1; i >= 0; i -= 1) {
            const { id } = everyone[i];
            if (id && everyone.findIndex(p => p.id === id) !== i) everyone.splice(i, 1);
        }

        // A player one analyst has ranked and another hasn't is not missing
        // from the second board — he is UNRANKED on it. Dropping him meant a
        // player Ryan rated highly simply did not exist on Dan's board, so
        // there was nowhere to disagree. Every board carries every player;
        // what differs is where each one has been placed.
        const pools = Object.fromEntries(Object.keys(files).map(boardId => {
            // A board with NO rankings file is the same case with an empty
            // file: it carries every player, all of them unranked. That is
            // what a board created in the app is, and what its own dialog
            // promises — "every player starts unranked".
            //
            // This used to return the file's own emptiness, which reads as
            // "there is no pool for this board", and the consumer then fell
            // back to the DEFAULT pool: `pools?.[activeBoard] ?? players`.
            // So a brand new empty board opened showing the consensus board's
            // placements — 313 ranked players, none of them its own, and it
            // survived a reload because nothing about it was stale.
            const file = placements[boardId] ?? [];

            // First row wins, matching the shared pool above and the board
            // store's own rule. It used to be `new Map(file.map(…))`, which
            // takes the LAST — so a file that rated a man twice had his
            // identity taken from the first row and his placement from the
            // last, two opposite rules eight lines apart.
            const own = new Map();
            file.forEach(p => { const k = keyOf(p); if (!own.has(k)) own.set(k, p); });
            return [boardId, everyone.map(p => {
                const mine = own.get(keyOf(p));
                return mine
                    ? { ...p, round: mine.round, tier: mine.tier, overallRank: mine.overallRank, isFavorite: mine.isFavorite }
                    : { ...p, round: null, tier: null, overallRank: null, isFavorite: false };
            })];
        }));

        // A board's placements used to be SEEDED here, from its rankings file:
        // seedBoard materialised an entry per player, attachPlayerIds joined
        // them, seedFavourites turned a `*` into a tag. All three are the
        // seeder's now, and the entries arrive in the snapshot already joined.
        //
        // What this cost while it lived here: every board was handed the full
        // union as its pool whether its own entries had loaded or not, so an
        // unread board looked empty and got all 328 placements rewritten from
        // the file. On a board somebody else owned every one of those writes was
        // refused — 328 entries and the board's own stamp, 329 failures for the
        // act of opening a board.
        // The worked example was seeded here. It is in the snapshot now, filed
        // under Dan by the seeder, so there is nothing for the app to write.
        return pools;
    });
}

// Adding a prospect has to reach boards that are already on screen, so the
// hook subscribes rather than only reading at mount.
let generation = 0;
const listeners = new Set();

/** Re-merges the prospect list into every mounted board's pool. */
export function invalidatePools() {
    generation += 1;
    listeners.forEach(fn => fn());
}

/**
 * Forgets the BOARD LIST as well as the pools.
 *
 * `loadFiles` reads `listBoards(null, { all: true })` once and caches the promise for the life of
 * the page, so a board created after that read is in neither `files` nor
 * `pools` — and a board missing from `pools` falls back to the default pool at
 * `pools?.[activeBoard] ?? players`. A new empty board therefore opened showing
 * the consensus board's placements until the page was reloaded.
 *
 * Kept distinct from `invalidatePools` because callers distinguish them, though
 * there is no longer a file cache to drop: a pool is rebuilt from the board
 * entries, which is what both of these now mean.
 */
export function invalidateBoards() {
    invalidatePools();
}


export default function useBoardRankings(fallback, { allBoards = false } = {}) {
    const [pools, setPools] = useState(null);
    const [gen, setGen] = useState(generation);

    useEffect(() => {
        const bump = () => setGen(generation);
        listeners.add(bump);
        return () => { listeners.delete(bump); };
    }, []);

    useEffect(() => {
        let cancelled = false;
        loadPools({ allBoards }).then(loaded => { if (!cancelled) setPools(loaded); });
        return () => { cancelled = true; };
    }, [gen, allBoards]);

    // Memoised so the returned object is stable between renders. Callers use
    // it as an effect dependency — "the pools have arrived" is the signal that
    // the boards have been seeded and are worth re-reading — and a fresh
    // object every render would make that fire forever.

    const resolved = useMemo(
        () => (pools ? Object.fromEntries(Object.keys(pools).map(b => [b, pools[b]?.length ? pools[b] : fallback])) : null),
        [pools, fallback],
    );

    if (!resolved) return { pools: null, loading: true, duplicates: [] };
    return { pools: resolved, loading: false, };
}
