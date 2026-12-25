import React, { useState } from 'react';
import { repeats, statusOf, unresolved } from '../utils/reviewRow';
import PlayerReview from './PlayerReview';

const STATUS = { perfect: 'already known', chosen: 'picked', new: 'new', open: 'choose who' };

/**
 * An import as one list: the rows that need a decision first, with a red
 * border, then the rest. A row keeps its place once shown, so it does not move
 * away under whoever is typing in it.
 *
 * @param {Array} ids a key per row that stays with it
 * @param {boolean} ready every player has been searched
 * @param {(i: number) => {head?: React.ReactNode, body?: React.ReactNode}} [extras]
 */
export default function ImportReview({ reviews, ids, ready, onReview, spots, mayRepeat = false, extras }) {
    const repeatOf = mayRepeat ? [] : repeats(reviews);
    const blocked = i => unresolved(reviews[i], repeatOf[i]);
    const problems = () => new Set(ids.filter((_, i) => blocked(i)));
    const [first, setFirst] = useState(() => ({ ready, ids: problems() }));
    // Once more when every player has been searched: that is when doubts appear.
    if (ready && !first.ready) setFirst({ ready, ids: problems() });

    const order = reviews.map((_, i) => i).sort((a, b) => first.ids.has(ids[b]) - first.ids.has(ids[a]));

    return (
        <div className="ap-verify-list">
            {order.map((i) => {
                const row = reviews[i];
                const { head, body } = extras?.(i) ?? {};
                return (
                    <div key={ids[i]} className={`ap-player ap-item ${blocked(i) ? 'blocked' : ''}`}>
                        <PlayerReview row={row} spots={spots} compact onChange={next => onReview(i, next)}
                            head={(
                                <>
                                    <span className="ap-status">
                                        {repeatOf[i] >= 0 ? `same as row ${repeatOf[i] + 1}` : STATUS[statusOf(row)]}
                                    </span>
                                    {head}
                                </>
                            )}>
                            {body}
                        </PlayerReview>
                    </div>
                );
            })}
        </div>
    );
}
