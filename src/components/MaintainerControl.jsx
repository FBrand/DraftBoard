import React, { useEffect, useState } from 'react';
import { ConfirmDialog } from './Dialogs';
import { maintainerOf, followMaintainers } from '../utils/roles';
import { isExpert } from '../utils/permissions';
import { followAdmins, followInvites, isAdminEmail, ownerRevokedLocally, voiceName } from '../utils/people';
import { AUTHOR_NAMES } from '../utils/records';
import useStoreChanges from '../hooks/useStoreChanges';
import { currentUser } from '../utils/auth';

/**
 * Who publishes the consensus board or an official chart, and the way to take
 * or give up that role. Experts on the shared build only.
 */
export default function MaintainerControl({ seasonId, role, label }) {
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

    if (!shown) return null;

    const held = maintainerOf(seasonId, role);
    const { holder, mine, pending: asked } = held;
    const name = holder ? (voiceName(holder) ?? 'An expert') : null;
    const act = (fn, opts) => () => { fn(again, opts); again(); };

    if (asked) return <span className="lead-control">{asked === 'claim' ? 'Claiming…' : 'Releasing…'}</span>;

    if (mine) {
        return (
            <span className="lead-control lead-mine">
                <strong>You maintain the {label}</strong>
                <button type="button" className="action-pill" onClick={act(held.release)}>Release</button>
            </span>
        );
    }

    if (!holder || ownerRevokedLocally(holder)) {
        return (
            <span className="lead-control">
                {holder ? `${name} no longer has access` : `Nobody maintains the ${label}`}
                <button type="button" className="action-pill"
                    onClick={act(held.claim, { revoked: ownerRevokedLocally })}>Maintain it</button>
            </span>
        );
    }

    return (
        <span className="lead-control lead-following">
            <strong>{name}</strong> maintains the {label}
            {isAdminEmail(currentUser()?.email) && (
                <button type="button" className="action-pill" onClick={() => setReleasing(true)}>Release their role</button>
            )}
            {releasing && (
                <ConfirmDialog
                    title={`Release ${name}'s role?`}
                    message="Nothing changes until somebody else takes it over. Do this only if they are away."
                    confirmLabel="Release their role"
                    onCancel={() => setReleasing(false)}
                    onConfirm={() => { setReleasing(false); act(held.release, { asAdmin: true })(); }}
                />
            )}
        </span>
    );
}
