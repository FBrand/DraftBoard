import { useCallback, useEffect, useMemo, useState } from 'react';
import useUrlParam from './useUrlParam';
import { repository } from '../data/repository';
import { entriesPath, openBoardEntries } from '../data/boardEntries';
import { boardBySlug, listBoards } from '../utils/boardRegistry';
import { resolveBoardPlayers, placeOnBoard } from '../utils/boardPlayers';

/** The pool as the selected board has it, following that board's changes. */
export default function useBoardPlayers(players, view) {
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

    const placePlayer = useCallback((player, target) => {
        placeOnBoard(boardId, player, target);
        setEpoch(e => e + 1);
    }, [boardId]);

    return [boardPlayers, placePlayer];
}
