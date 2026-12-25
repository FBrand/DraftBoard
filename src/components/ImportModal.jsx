import React, { useState, useEffect } from 'react';
import useEscapeKey from '../hooks/useEscapeKey';
import { ensureAllPlayers } from '../utils/seasonPlayers';
import { refresh, repeats, statusOf, unresolved } from '../utils/reviewRow';
import { loadRegistry } from '../utils/playerRegistry';
import ImportReview from './ImportReview';

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Asks about every row of a file before any of it is stored.
 *
 * @param {(rows: object[]) => object[]} review adds each row's `review`
 * @param {(reviewed: object[]) => string} [note] what else confirming will do
 * @param {boolean} [mayRepeat] two rows may be the same player
 */
export default function ImportModal({ title, rows, review, note, spots, mayRepeat = false, onConfirm, onCancel }) {
    const [reviewed, setReviewed] = useState(() => review(rows));
    const [selected, setSelected] = useState(() => Math.max(0, reviewed.findIndex(r => statusOf(r.review) === 'open')));
    const [everyone, setEveryone] = useState(false);
    useEffect(() => {
        ensureAllPlayers().then(() => {
            setEveryone(true);
            const players = loadRegistry();
            setReviewed(prev => prev.map(r => ({ ...r, review: refresh(r.review, players) })));
        }, () => setEveryone(false));
    }, []);
    useEscapeKey(onCancel, true);

    const reviews = reviewed.map(r => r.review);
    const repeatOf = mayRepeat ? [] : repeats(reviews);
    const open = reviews.filter((r, i) => unresolved(r, repeatOf[i])).length;
    const fresh = reviews.filter(r => statusOf(r) === 'new').length;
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
                    {count(reviews.length, 'player')} in this file.
                    {fresh > 0 && ` ${fresh} the app has never seen — importing adds them as new players.`}
                    {note && ` ${note(reviewed)}`}
                </p>
                <ImportReview reviews={reviews} selected={selected} onSelect={setSelected} spots={spots} mayRepeat={mayRepeat}
                    onReview={(i, next) => setReviewed(prev => prev.map((r, j) => (j === i ? { ...r, review: next } : r)))}>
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
