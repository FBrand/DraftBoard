import React, { useState, useEffect } from 'react';
import useEscapeKey from '../hooks/useEscapeKey';
import { ensureAllPlayers } from '../utils/seasonPlayers';
import { refresh, repeats, statusOf, unresolved } from '../utils/reviewRow';
import { reviewRosterRows } from '../utils/rosterImport';
import ImportReview from './ImportReview';

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Asks about every row of a file before any of it is stored. */
export default function RosterImportModal({ title, rows, team, spots, onConfirm, onCancel }) {
    const [reviewed, setReviewed] = useState(() => reviewRosterRows(rows, team));
    const [selected, setSelected] = useState(() => Math.max(0, reviewed.findIndex(r => statusOf(r.review) === 'open')));
    const [everyone, setEveryone] = useState(false);
    useEffect(() => {
        ensureAllPlayers().then(() => {
            setEveryone(true);
            setReviewed(prev => prev.map(r => ({ ...r, review: refresh(r.review) })));
        }, () => setEveryone(false));
    }, []);
    useEscapeKey(onCancel, true);

    const reviews = reviewed.map(r => r.review);
    const repeatOf = repeats(reviews);
    const open = reviews.filter((r, i) => unresolved(r, repeatOf[i])).length;
    const fresh = reviews.filter(r => statusOf(r) === 'new').length;
    const known = spots.map(s => s.toUpperCase());
    const unplaced = reviewed.filter(r => r.zone !== 'ir' && r.zone !== 'cut'
        && !known.includes(String(r.review.fields.spot ?? '').toUpperCase())).length;
    const leaveOut = () => {
        setReviewed(prev => prev.filter((_, j) => j !== selected));
        setSelected(s => Math.max(0, Math.min(s, reviewed.length - 2)));
    };

    return (
        <div className="modal-overlay" onClick={onCancel}>
            <div className="modal-content add-prospects" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h2>{title}</h2>
                    <button className="close-button" onClick={onCancel}>&times;</button>
                </div>
                <p className="ap-hint">
                    {count(reviews.length, 'player')} in this file, replacing the current depth chart.
                    {fresh > 0 && ` ${fresh} the app has never seen — importing adds them as new players.`}
                    {unplaced > 0 && ` ${count(unplaced, 'line')} with no spot on this chart will go to Cuts.`}
                </p>
                <ImportReview reviews={reviews} selected={selected} onSelect={setSelected} spots={spots}
                    onReview={(i, review) => setReviewed(prev => prev.map((r, j) => (j === i ? { ...r, review } : r)))}>
                    <button type="button" className="ap-link" onClick={leaveOut}>Leave this line out</button>
                </ImportReview>
                <div className="modal-actions ap-actions">
                    <button type="button" className="action-button secondary" onClick={onCancel}>Cancel</button>
                    <div style={{ flex: 1 }} />
                    {open > 0 && <span className="ap-blocked-note">{count(open, 'row')} still to resolve</span>}
                    <button type="button" className="action-button primary" disabled={!everyone || open > 0 || !reviewed.length}
                        onClick={() => onConfirm(reviewed)}>Import</button>
                </div>
            </div>
        </div>
    );
}
