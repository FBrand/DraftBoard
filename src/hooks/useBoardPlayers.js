import { useCallback, useEffect, useMemo, useState } from 'react';
import useUrlParam from './useUrlParam';
import { repository } from '../data/repository';
import { entriesPath, openBoardEntries } from '../data/boardEntries';
import { boardBySlug, listBoards } from '../utils/boardRegistry';
import { resolveBoardPlayers, placeOnBoard, readOnBoard, mayPlace } from '../utils/boardPlayers';

/** The pool as the selected board has it, following that board's changes. */
export default function useBoardPlayers(players, view, draftedPlayers = []) {
    const [slug] = useUrlParam('board', '');
    const boardId = (boardBySlug(slug) ?? listBoards()[0])?.id ?? null;
    const [epoch, setEpoch] = useState(0);

    useEffect(() => {
        if (!boardId) return undefined;
        const changed = () => setEpoch(e => e + 1);
        openBoardEntries([boardId]).then(changed);
        return repository.follow(entriesPath(boardId), changed);
    }, [boardId]);

    const boardPlayers = useMemo(() => {
        const board = (boardBySlug(slug) ?? listBoards()[0]);
        return board ? resolveBoardPlayers(players, board.slug) : players;
    // `epoch` and `view` stand for the entries, which live outside React.
    }, [players, slug, view, epoch, boardId]);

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

    return [shown, placePlayer, mayPlace(boardId) ? readAs : null];
}
