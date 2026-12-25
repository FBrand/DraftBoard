import React, { useEffect, useState } from 'react';
import { ConfirmDialog } from './Dialogs';
import { repository } from '../data/repository';
import { MAINTAINERS, roleId, holderOf, iHold, pendingOn, claim, release, followMaintainers } from '../data/holding';
import { authorById, followAdmins, followInvites, isAdminEmail, ownerRevokedLocally } from '../utils/boardRegistry';
import { currentUser } from '../utils/auth';

/**
 * Who publishes the consensus board or an official chart, and the way to take
 * or give up that role. Experts on the shared build only.
 */
export default function MaintainerControl({ seasonId, role, label, onChange }) {
    const shown = repository.isLive() && !!repository.isExpert?.() && !!seasonId;
    const [, setHeard] = useState(0);
    const [releasing, setReleasing] = useState(false);
    const again = () => { setHeard(n => n + 1); onChange?.(); };

    useEffect(() => {
        if (!shown) return undefined;
        const stops = [followMaintainers(again), followInvites(again), followAdmins(again)];
        return () => stops.forEach(stop => stop());
        // `again` is new on every render and says the same thing.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [shown]);

    if (!shown) return null;

    const id = roleId(seasonId, role);
    const holder = holderOf(MAINTAINERS, id);
    const mine = iHold(MAINTAINERS, id);
    const name = holder ? (authorById(holder)?.name ?? holder) : null;
    const act = (fn, opts) => () => { fn(MAINTAINERS, id, again, opts); again(); };
    const asked = pendingOn(MAINTAINERS, id);

    if (asked) return <span className="lead-control">{asked === 'claim' ? 'Claiming…' : 'Releasing…'}</span>;

    if (mine) {
        return (
            <span className="lead-control lead-mine">
                <strong>You maintain the {label}</strong>
                <button type="button" className="action-pill" onClick={act(release)}>Release</button>
            </span>
        );
    }

    if (!holder || ownerRevokedLocally(holder)) {
        return (
            <span className="lead-control">
                {holder ? `${name} no longer has access` : `Nobody maintains the ${label}`}
                <button type="button" className="action-pill"
                    onClick={act(claim, { revoked: ownerRevokedLocally })}>Maintain it</button>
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
                    onConfirm={() => { setReleasing(false); act(release, { asAdmin: true })(); }}
                />
            )}
        </span>
    );
}
