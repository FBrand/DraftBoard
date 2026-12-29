import React, { useEffect, useState } from 'react';
import {
    OFFICIAL, chartChoices, chartRows, openChoices, onlyOfficial, followChoices, myVisibility, setMyVisibility,
} from '../utils/sharedCharts';
import useStoreChanges from '../hooks/useStoreChanges';
import { myId } from '../utils/session';
import { isExpert } from '../utils/permissions';
import BoardSwitcher from './BoardSwitcher';

/** Whose chart is on screen and, for an expert's own, who may see it. */
export default function ChartSelector({ stage, label, scope, onChange }) {
    const [, setHeard] = useState(0);
    const [known, setKnown] = useState(false);
    const again = () => setHeard(n => n + 1);
    const me = myId(), expert = isExpert();

    useEffect(() => {
        let stop = () => {}, left = false;
        openChoices().then(() => {
            if (left) return;
            stop = followChoices(again);
            setKnown(true);
            again();
        }, () => {});
        return () => { left = true; stop(); };
    }, [me, expert]);

    useStoreChanges(chartRows(stage));
    const noOwn = onlyOfficial(stage);
    const choices = known ? chartChoices(stage) : [];
    // Hidden or gone while being looked at: back to your own, without a word.
    const gone = known && !!scope && !choices.some(c => c.id === scope);
    useEffect(() => { if (gone) onChange(null); }, [gone, onChange]);

    // Nothing to choose between, and nothing of one's own to hide.
    if (!choices.length && !expert) return null;

    return (
        <>
            <BoardSwitcher label={label.toUpperCase()} name={`Whose ${label}`}
                boards={[...(noOwn ? [] : [{ id: 'mine', label: 'Yours' }]), ...choices.map(c => ({
                    id: c.id, label: c.name, authorId: c.id === OFFICIAL ? null : c.id,
                }))]}
                activeId={scope ?? (noOwn ? OFFICIAL : 'mine')}
                onSelect={b => onChange(b.id === 'mine' || (noOwn && b.id === OFFICIAL) ? null : b.id)} />
            {!scope && !noOwn && expert && known && (
                <label className="board-switcher">
                    <span className="switcher-label">VISIBLE TO</span>
                    <select className="header-select visibility-select" aria-label={`Who can see your ${label}`}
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
