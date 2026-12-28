import { useCallback, useEffect, useMemo, useState } from 'react';
import useUrlParam from './useUrlParam';
import useStoreChanges from './useStoreChanges';
import { BOARDS_COLLECTION } from '../utils/records';
import { repository } from '../data/repository';
import { entriesPath, openBoardEntries } from '../data/boardEntries';
import { boardById, boardBySlug, listBoards } from '../utils/boardRegistry';
import { resolveBoardPlayers, placeOnBoard, readOnBoard, mayPlace } from '../utils/boardPlayers';

/** The pool as the selected board has it, following that board's changes. */
export default function useBoardPlayers(players, view, draftedPlayers = []) {
    const [slug] = useUrlParam('board', '');
    // The list arrives after the first draw, and nothing else need draw this again.
    useStoreChanges([BOARDS_COLLECTION]);
    const wanted = (boardBySlug(slug) ?? listBoards()[0])?.id ?? null;
    const [opened, setOpened] = useState(wanted);
    const [epoch, setEpoch] = useState(0);
    // The board on screen stays until the one asked for has arrived, or the
    // whole class would stand unranked for a moment.
    const boardId = !opened || (wanted && repository.hasRead(entriesPath(wanted))) ? wanted : opened;

    useEffect(() => {
        if (!wanted) return undefined;
        let stale = false;
        const changed = () => {
            if (stale) return;
            setOpened(wanted);
            setEpoch(e => e + 1);
        };
        // Followed first: the listener's first answer is then the load, not a second read.
        const stop = repository.follow(entriesPath(wanted), changed);
        openBoardEntries([wanted]).then(changed);
        return () => { stale = true; stop(); };
    }, [wanted]);

    const boardPlayers = useMemo(() => {
        const board = boardById(boardId) ?? listBoards()[0];
        return board ? resolveBoardPlayers(players, board.slug) : players;
    // `epoch` and `view` stand for the entries, which live outside React.
    }, [players, view, epoch, boardId]);

    // Players only the board knows are not in the draft's own pool, so who is
    // taken is read from the picks.
    const shown = useMemo(() => {
        const taken = new Map(draftedPlayers.map(d => [d.playerId ?? d.id, d]).filter(([id]) => id));
        return boardPlayers.map((p) => {
            const pick = !p.drafted && p.id ? taken.get(p.id) : null;
            return pick ? {
                ...p, drafted: true, pickNumber: pick.pickNumber, team: pick.team, draftedByUs: pick.draftedByUs,
            } : p;
        });
    }, [boardPlayers, draftedPlayers]);

    const placePlayer = useCallback((player, target) => {
        placeOnBoard(boardId, player, target);
        setEpoch(e => e + 1);
    }, [boardId]);

    const readAs = useCallback((player, position) => {
        readOnBoard(boardId, player, position);
        setEpoch(e => e + 1);
    }, [boardId]);

    // The board on screen, which lags the one asked for: whatever marks it follows this.
    return [shown, placePlayer, mayPlace(boardId) ? readAs : null, boardId];
}
