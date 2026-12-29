import React, { useEffect, useState } from 'react';
import useStoreChanges from './useStoreChanges';
import { ConfirmDialog } from '../components/Dialogs';
import { maintainerOf, followMaintainers } from '../utils/roles';
import { isExpert } from '../utils/permissions';
import { followAdmins, followInvites, isAdminEmail, ownerRevokedLocally, voiceName } from '../utils/people';
import { AUTHOR_NAMES } from '../utils/records';
import { currentUser } from '../utils/auth';

/**
 * Who holds a publishing role (the shared board, an official chart) and what
 * this person may do about it. Experts on the shared build only. `claim`,
 * `release` and `releaseTheirs` are null where not offered; `dialog` asks before
 * the last and is drawn by the caller.
 */
export default function useMaintainer(seasonId, role) {
    const shown = isExpert() && !!seasonId;
    const [, setHeard] = useState(0);
    const [releasing, setReleasing] = useState(false);
    useStoreChanges([AUTHOR_NAMES]);
    const again = () => setHeard(n => n + 1);

    useEffect(() => {
        if (!shown) return undefined;
        const stops = [followMaintainers(again), followInvites(again), followAdmins(again)];
        return () => stops.forEach(stop => stop());
        // `again` is new on every render and says the same thing.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [shown]);

    if (!shown) return { shown, claim: null, release: null, releaseTheirs: null, dialog: null };

    const held = maintainerOf(seasonId, role);
    const { holder, mine, pending } = held;
    const name = holder ? (voiceName(holder) ?? 'An expert') : null;
    // A holder who has lost his access leaves the role free.
    const revoked = !!holder && !mine && ownerRevokedLocally(holder);
    const act = (fn, opts) => () => { fn(again, opts); again(); };
    const free = !pending && !mine && (!holder || revoked);

    return {
        shown, holder, mine, name, pending, revoked,
        claim: free ? act(held.claim, { revoked: ownerRevokedLocally }) : null,
        release: !pending && mine ? act(held.release) : null,
        releaseTheirs: !pending && !mine && holder && !revoked && isAdminEmail(currentUser()?.email)
            ? () => setReleasing(true) : null,
        dialog: releasing && (
            <ConfirmDialog
                title={`Release ${name}'s role?`}
                message="Nothing changes until somebody else takes it over. Do this only if they are away."
                confirmLabel="Release their role"
                onCancel={() => setReleasing(false)}
                onConfirm={() => { setReleasing(false); act(held.release, { asAdmin: true })(); }}
            />
        ),
    };
}
