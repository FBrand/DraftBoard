import { useEffect } from 'react';
import { followInvites } from '../utils/people';
import { refreshBoards } from '../utils/boardRegistry';
import { isShared } from '../utils/session';

/** Which boards may be listed depends on who is asking and who is still invited. */
export default function useBoardAccess(loading, authUser, isExpert) {
    useEffect(() => {
        if (loading || !authUser || !isShared()) return undefined;
        const again = () => { refreshBoards().catch(() => {}); };
        again();
        return isExpert ? followInvites(again) : undefined;
    }, [loading, authUser, isExpert]);
}
