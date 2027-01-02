import React, { useState, useEffect } from 'react';
import useEscapeKey from '../hooks/useEscapeKey';
import { ensureAllPlayers } from '../utils/seasonPlayers';
import { refresh, repeats, sharedPicks, statusOf, unresolved, reviewHeading } from '../utils/reviewRow';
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
    const [reviewed, setReviewed] = useState(() => review(rows).map((r, key) => ({ ...r, key })));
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
    const shared = sharedPicks(reviewed);
    const open = reviews.filter((r, i) => unresolved(r, repeatOf[i], shared[i])).length;
    const fresh = reviews.filter(r => statusOf(r) === 'new').length;
    const leaveOut = i => setReviewed(prev => prev.filter((_, j) => j !== i));

    return (
        <div className="modal-overlay" onClick={onCancel}>
            <div className="modal-content add-prospects" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h2>{reviewHeading(open, everyone)}<span className="ap-title">{title}</span></h2>
                    <button className="close-button" onClick={onCancel}>&times;</button>
                </div>
                <p className="ap-hint">
                    {count(reviews.length, 'player')} in this file.
                    {fresh > 0 && ` ${fresh} the app has never seen — importing adds them as new players.`}
                    {note && ` ${note(reviewed)}`}
                </p>
                <ImportReview reviews={reviews} ids={reviewed.map(r => r.key)} ready={everyone} spots={spots} mayRepeat={mayRepeat} shared={shared}
                    onReview={(i, next) => setReviewed(prev => prev.map((r, j) => (j === i ? { ...r, review: next } : r)))}
                    extras={i => ({ head: (
                        <button type="button" className="ap-remove" title="Leave this line out" aria-label="Leave this line out"
                            onClick={() => leaveOut(i)}>&times;</button>
                    ) })} />
                <div className="modal-actions ap-actions">
                    <button type="button" className="action-button secondary" onClick={onCancel}>Cancel</button>
                    <div style={{ flex: 1 }} />
                    <button type="button" className="action-button primary" disabled={!everyone || open > 0 || !reviewed.length}
                        onClick={() => onConfirm(reviewed)}>Import</button>
                </div>
            </div>
        </div>
    );
}
