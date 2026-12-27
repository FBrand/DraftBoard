import { useMemo, useCallback, useEffect, useState } from 'react';
import useStoreChanges from './useStoreChanges';
import * as scoutingState from '../utils/scoutingState';
import { listBoards, followBoards } from '../utils/boardRegistry';
import { entriesPath } from '../data/boardEntries';

/**
 * Which scouting board is on screen: the one `?board=` names. Showing tags from
 * the wrong analyst's board would be worse than showing none.
 */
export function boardForCurrentRankings() {
    const boards = listBoards();
    const fallback = boards[0]?.id ?? null;
    try {
        const url = new URLSearchParams(window.location.search).get('board') ?? '';
        const match = boards.find(b => b.slug === url);
        return match?.id ?? fallback;
    } catch {
        return fallback;
    }
}

/** A board's tags by player id. */
export function loadTagIndex(entries) {
    return new Map(entries.filter(e => e.playerId).map(e => [e.playerId, e.tag ?? null]));
}

/** A card carries `id`, a pick `playerId`. */
export function tagFor(player, loaded) {
    return loaded.get(player?.id ?? player?.playerId) ?? null;
}

/**
 * Returns `tagFor(name, player)` — the scouting tag for a player on the given
 * board, so the draft board can draw the same markers Scouting does.
 * Read-only, and nothing is read for it: the board on screen is followed by
 * useBoardPlayers, so this only listens for what arrives.
 */
export default function usePlayerTags(board = null) {
    const key = board ?? boardForCurrentRankings();
    const changes = useStoreChanges(key ? [entriesPath(key)] : []);
    // The list of boards too: one added or renamed elsewhere shows in the switcher.
    const [, setListed] = useState(0);
    useEffect(() => followBoards(() => setListed(n => n + 1)), []);

    // Memoise the data, not a closure over it — a useMemo that returns a
    // function defeats the React compiler's memoisation checks.
    const loaded = useMemo(() => {
        const entries = key ? scoutingState.loadState(key)?.entries ?? [] : [];
        return loadTagIndex(entries);
        // loadState() reads the repository, so `changes` is the only sign that
        // the store underneath moved.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, changes]);

    return useCallback((name, player) => tagFor(player, loaded), [loaded]);
}
