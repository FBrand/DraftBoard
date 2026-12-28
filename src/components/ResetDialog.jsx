import React, { useEffect, useState } from 'react';
import useEscapeKey from '../hooks/useEscapeKey';
import { STAGES, resettable, resetStages, resetShown, backUpFirst } from '../utils/reset';

/**
 * Asks before something of one's own is reset, and offers a backup first.
 *
 * With `seasonId` and no `stage` it is the season's window, a tick for each stage.
 * With a `stage` it resets that one. `onReset` does it instead where the screen
 * holds the state itself, and then nothing is reloaded.
 */
export default function ResetDialog({ title, message, seasonId, stage = null, onReset = null, onClose }) {
    const season = !stage && !onReset;
    const [have, setHave] = useState(null);
    const [picked, setPicked] = useState(() => new Set(STAGES.filter(s => s.ticked).map(s => s.id)));
    const [backup, setBackup] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [done, setDone] = useState(null);
    useEffect(() => {
        if (season) resettable(seasonId).then(setHave, e => setError(e.message));
    }, [season, seasonId]);
    // Once something was reset the screens hold what was there: only the reload is left.
    useEscapeKey(() => { if (!busy && !done) onClose(); });

    const chosen = season ? STAGES.filter(s => picked.has(s.id) && have?.[s.id]) : [];
    const toggle = id => setPicked((held) => {
        const next = new Set(held);
        if (!next.delete(id)) next.add(id);
        return next;
    });

    const run = async () => {
        setBusy(true);
        setError(null);
        try {
            if (backup) await backUpFirst();
            if (onReset) {
                await resetShown(onReset);
                onClose();
                return;
            }
            const { done: reset, failed } = await resetStages(seasonId, season ? chosen.map(s => s.id) : [stage]);
            const label = id => STAGES.find(s => s.id === id).label;
            // Not reloaded by itself: that could cut the download off.
            setDone([
                backup && 'Backup downloaded.',
                reset.length && `Reset: ${reset.map(label).join(', ')}.`,
                ...failed.map(f => `Not reset: ${label(f.stage)}, because: ${f.why}`),
            ].filter(Boolean).join(' '));
        } catch (err) {
            setError(err.message);
        }
        setBusy(false);
    };

    const tick = (key, checked, onChange, text, disabled = false) => (
        <label key={key} className={`reset-line ${disabled ? 'reset-none' : ''}`}>
            <input type="checkbox" checked={checked} disabled={disabled || busy} onChange={onChange} />{' '}{text}
        </label>
    );

    return (
        <div className="modal-overlay rv-inline-dialog">
            <div className="modal-content reset-dialog">
                <div className="modal-header">
                    <h2>{title}</h2>
                </div>
                <div className="modal-body">
                    {done ? <p role="status">{done}</p> : (
                        <>
                            {message && <p>{message}</p>}
                            {tick('backup', backup, () => setBackup(v => !v), 'Back up first')}
                            {season && STAGES.map(s => tick(s.id, picked.has(s.id) && !!have?.[s.id], () => toggle(s.id),
                                <>{s.label} <span className="reset-does">{s.does}</span></>, !have?.[s.id]))}
                            {error && <div className="ap-error" role="alert">{error}</div>}
                        </>
                    )}
                </div>
                <div className="modal-footer">
                    {done ? <button type="button" className="save-pill" onClick={() => window.location.reload()}>OK</button> : (
                        <>
                            <button type="button" className="cancel-pill" onClick={onClose} disabled={busy}>Cancel</button>
                            <button type="button" className="save-pill" onClick={run} disabled={busy || (season && !chosen.length)}>Reset</button>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
