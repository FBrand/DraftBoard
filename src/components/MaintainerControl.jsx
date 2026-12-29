import React from 'react';
import useMaintainer from '../hooks/useMaintainer';

/** Who publishes an official chart, and the way to take or give up that role. */
export default function MaintainerControl({ seasonId, role, label }) {
    const { shown, holder, mine, name, pending, revoked, claim, release, releaseTheirs, dialog } = useMaintainer(seasonId, role);

    if (!shown) return null;

    if (pending) return <span className="lead-control">{pending === 'claim' ? 'Claiming…' : 'Releasing…'}</span>;

    if (mine) {
        return (
            <span className="lead-control lead-mine">
                <strong>You maintain the {label}</strong>
                <button type="button" className="action-pill" onClick={release}>Release</button>
            </span>
        );
    }

    if (!holder || revoked) {
        return (
            <span className="lead-control">
                {holder ? `${name} no longer has access` : `Nobody maintains the ${label}`}
                <button type="button" className="action-pill" onClick={claim}>Maintain it</button>
            </span>
        );
    }

    return (
        <span className="lead-control lead-following">
            <strong>{name}</strong> maintains the {label}
            {releaseTheirs && <button type="button" className="action-pill" onClick={releaseTheirs}>Release their role</button>}
            {dialog}
        </span>
    );
}
