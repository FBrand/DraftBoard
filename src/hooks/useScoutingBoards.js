import { useCallback, useEffect, useState } from 'react';
import { listBoards, followBoards } from '../utils/boardRegistry';
import * as scoutingState from '../utils/scoutingState';
import { isShared } from '../utils/session';

const every = () => listBoards(null, { all: true });

/** Every board's record, followed: claimed, hidden or created elsewhere shows up. */
export function useBoardList() {
    const [everyBoard, setEveryBoard] = useState(every);
    const reread = useCallback(() => setEveryBoard(every()), []);
    useEffect(() => followBoards(reread), [reread]);
    return [everyBoard, reread];
}

/** Each board's placements, kept level with the store. */
export function useBoardStates(pools, activeBoard, reread) {
    const [boards, setBoards] = useState({});

    // Read again once the pools are in, or an edit would be computed against a
    // board that had not arrived and saved over it.
    useEffect(() => {
        if (!pools) return;
        reread();
        // eslint-disable-next-line react-hooks/set-state-in-effect -- the pools arriving is the event.
        setBoards(Object.fromEntries(every().map(b => [b.id, scoutingState.loadState(b.id)])));
    }, [pools, reread]);

    // Somebody else's move arrives while the page is open. Only the board being
    // looked at, and only where there is something to follow.
    useEffect(() => {
        if (!pools || !activeBoard || !isShared()) return undefined;
        return scoutingState.followBoardState(activeBoard,
            state => setBoards(prev => ({ ...prev, [activeBoard]: state })));
    }, [pools, activeBoard]);

    return [boards, setBoards];
}
