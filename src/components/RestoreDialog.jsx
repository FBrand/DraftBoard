import React, { useEffect, useState } from 'react';
import { restorePlan, restorePlaces } from '../utils/restore';
import useEscapeKey from '../hooks/useEscapeKey';
import TickedList from './TickedList';

/** What a backup file would put back, place by place: nothing is written that is not ticked. */
export default function RestoreDialog({ file, onDone, onClose }) {
    const [places, setPlaces] = useState(null);
    const [error, setError] = useState(null);
    const [ticked, setTicked] = useState(new Set());
    const [busy, setBusy] = useState(false);
    useEscapeKey(onClose);

    useEffect(() => {
        let stale = false;
        restorePlan(file).then((found) => {
            if (stale) return;
            setPlaces(found);
            setTicked(new Set(found.filter(p => p.on).map(p => p.key)));
        }, e => setError(e.message));
        return () => { stale = true; };
    }, [file]);

    const toggle = key => setTicked((held) => {
        const next = new Set(held);
        if (!next.delete(key)) next.add(key);
        return next;
    });
    const run = async () => {
        setBusy(true);
        await onDone(await restorePlaces(places.filter(p => ticked.has(p.key))));
    };

    return (
        <div className="modal-overlay rv-inline-dialog">
            <div className="modal-content restore-dialog">
                <div className="modal-header">
                    <h2>Restore from the file of {new Date(file.exportedAt).toLocaleDateString()}</h2>
                    <button type="button" className="close-btn" onClick={onClose} disabled={busy}>&times;</button>
                </div>
                <div className="modal-body">
                    {error && <div role="alert">{error}</div>}
                    {!places && !error && <p>Comparing the file with the database…</p>}
                    {places && !places.length && <p>The database holds everything in this file.</p>}
                    {places?.map(p => (
                        <div key={p.key}>
                            <label>
                                <input type="checkbox" checked={ticked.has(p.key)} disabled={!p.apply || !!p.blocked || busy} onChange={() => toggle(p.key)} />{' '}
                                {p.label}: {p.count} {p.kind}
                                {p.blocked && ` — ${p.blocked}`}
                            </label>
                            {p.details && <TickedList lines={p.details} />}
                        </div>
                    ))}
                    {!!places?.length && <p>What is missing is ticked. What differs has most likely changed since the file was made, so it is not: tick it to put the file's version back. Nothing the database holds beyond the file is deleted. A board nobody holds can only be deleted after it is claimed.</p>}
                    <p>Never restored: other people's private boards and charts (a file does not hold them), who holds a publishing role, and the draft lead.</p>
                    {!!places?.some(p => p.key.startsWith('seasons:') && p.kind === 'missing') && <p>Seasons are missing: restore, then import the file again for what needs them.</p>}
                </div>
                <div className="modal-footer">
                    <button type="button" className="cancel-pill" onClick={onClose} disabled={busy}>Close</button>
                    <button type="button" className="save-pill" onClick={run} disabled={busy || !ticked.size}>Restore ticked</button>
                </div>
            </div>
        </div>
    );
}
