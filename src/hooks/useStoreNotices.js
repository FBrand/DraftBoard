import { useEffect, useRef, useState } from 'react';
import { readShow, followShow } from '../utils/boardRegistry';
import { followSync, followWriteErrors, hasUnread } from '../utils/sync';
import { onDamaged } from '../utils/readStored';

/**
 * What the person has to be told about the store: the show moving on, a write
 * that was refused, updates that stopped, saved data that could not be read.
 * Returns whether something could not be read at all.
 */
export default function useStoreNotices(loading, setToast) {
    // Somebody else moving the show on does not move you; you are told.
    const shown = useRef(null);
    useEffect(() => {
        if (loading) return undefined;
        shown.current ??= readShow()?.id ?? null;
        return followShow(() => {
            const now = readShow();
            if (!now || now.id === shown.current) return;
            const first = shown.current == null;
            shown.current = now.id;
            if (first) return;
            setToast({ message: `The show moved to ${now.year}. Open Seasons to follow it.`, tone: 'info' });
        });
    }, [loading, setToast]);

    const [unread, setUnread] = useState(false);
    useEffect(() => followSync(() => setUnread(hasUnread())), []);

    useEffect(() => onDamaged((key) => setToast({
        message: `Some saved data could not be read (${key}). A copy was kept; it has not been deleted.`,
        tone: 'error',
    })), [setToast]);

    // Only for a refusal that will not come good on its own; a passing failure is
    // the sync indicator's job. A lost subscription is shown too: nothing retries it.
    useEffect(() => followWriteErrors(({ permanent, advice, error, op }) => {
        if (op === 'read') {
            setToast({ message: advice, tone: 'error' });
            return;
        }
        if (op === 'watch') {
            setToast({
                message: `${advice ?? 'Live updates stopped.'} Reload to catch up.`,
                tone: 'error',
            });
            return;
        }
        if (!permanent) return;
        setToast({
            message: `${advice ?? 'Could not save.'} Your work is still on screen. (${error?.message ?? 'write refused'})`,
            tone: 'error',
        });
    }), [setToast]);

    return unread;
}
