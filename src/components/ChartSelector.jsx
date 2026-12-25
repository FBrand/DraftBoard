import React, { useEffect, useState } from 'react';
import { chartChoices, openChoices, followChoices, myVisibility, setMyVisibility } from '../utils/sharedCharts';
import { isShared, myId } from '../utils/session';
import { isExpert } from '../utils/permissions';

/** Whose chart is on screen and, for an expert's own, who may see it. */
export default function ChartSelector({ stage, label, scope, onChange }) {
    const [, setHeard] = useState(0);
    const [known, setKnown] = useState(false);
    const again = () => setHeard(n => n + 1);
    const me = myId(), expert = isExpert();

    useEffect(() => {
        if (!isShared()) return undefined;
        let stop = () => {}, left = false;
        openChoices().then(() => {
            if (left) return;
            stop = followChoices(again);
            setKnown(true);
            again();
        }, () => {});
        return () => { left = true; stop(); };
    }, [me, expert]);

    const choices = known ? chartChoices(stage) : [];
    // Hidden or gone while being looked at: back to your own, without a word.
    const gone = known && !!scope && !choices.some(c => c.id === scope);
    useEffect(() => { if (gone) onChange(null); }, [gone, onChange]);

    if (!isShared()) return null;

    return (
        <>
            <label className="board-switcher">
                <span className="switcher-label">{label.toUpperCase()}</span>
                <select className="rv-ctrl-btn header-select" aria-label={`Whose ${label}`}
                    value={scope ?? ''} onChange={e => onChange(e.target.value || null)}>
                    <option value="">Yours</option>
                    {choices.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
            </label>
            {!scope && expert && known && (
                <label className="board-switcher">
                    <span className="switcher-label">VISIBLE TO</span>
                    <select className="rv-ctrl-btn header-select" aria-label={`Who can see your ${label}`}
                        value={myVisibility(stage)}
                        onChange={e => { setMyVisibility(stage, e.target.value); again(); }}>
                        <option value="expert">Experts only</option>
                        <option value="private">Just you</option>
                        <option value="public">Everyone</option>
                    </select>
                </label>
            )}
        </>
    );
}
