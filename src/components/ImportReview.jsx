import React, { memo, useEffect, useState } from 'react';
import { repeats, statusOf, unresolved } from '../utils/reviewRow';
import PlayerReview from './PlayerReview';

const STATUS = { perfect: 'already known', chosen: 'picked', new: 'new', open: 'choose who' };
/** A whole class is hundreds of rows: drawn this many at a time. */
const BATCH = 40;

/**
 * One player of the list. Drawn again only when something shown in it changed,
 * or a long list could not be typed in: `data` stands for whatever `extras`
 * draws from, and the callbacks only ever update state by index.
 */
const Row = memo(function Row({ row, index, blocked, status, spots, onReview, extras }) {
    const { head, body } = extras?.(index) ?? {};
    return (
        <div className={`ap-player ap-item ${blocked ? 'blocked' : ''}`}>
            <PlayerReview row={row} spots={spots} compact onChange={next => onReview(index, next)}
                head={(
                    <>
                        <span className="ap-status">{status}</span>
                        <span className="ap-line">#{index + 1}</span>
                        {head}
                    </>
                )}>
                {body}
            </PlayerReview>
        </div>
    );
}, (was, now) => was.row === now.row && was.index === now.index && was.blocked === now.blocked
    && was.status === now.status && was.data === now.data && String(was.spots) === String(now.spots));

/**
 * An import as one list: the rows that need a decision first, with a red
 * border, then the rest. A row keeps its place once shown, so it does not move
 * away under whoever is typing in it.
 *
 * @param {Array} ids a key per row that stays with it
 * @param {boolean} ready every player has been searched
 * @param {(number|null)[]} [shared] per row, the pick number another row holds too
 * @param {(i: number) => {head?: React.ReactNode, body?: React.ReactNode}} [extras]
 * @param {(i: number) => unknown} [data] what `extras(i)` draws from
 */
export default function ImportReview({ reviews, ids, ready, onReview, spots, mayRepeat = false, shared = [], extras, data }) {
    const repeatOf = mayRepeat ? [] : repeats(reviews);
    const blocked = i => unresolved(reviews[i], repeatOf[i], shared[i] ?? null);
    const statusText = (i) => {
        if (repeatOf[i] >= 0) return `same as #${repeatOf[i] + 1}`;
        return shared[i] != null ? `pick ${shared[i]} more than once` : STATUS[statusOf(reviews[i])];
    };
    const problems = () => new Set(ids.filter((_, i) => blocked(i)));
    const [first, setFirst] = useState(() => ({ ready, ids: problems() }));
    // Once more when every player has been searched: that is when doubts appear.
    if (ready && !first.ready) setFirst({ ready, ids: problems() });

    const order = reviews.map((_, i) => i).sort((a, b) => first.ids.has(ids[b]) - first.ids.has(ids[a]));
    const [shown, setShown] = useState(BATCH);
    const more = shown < order.length;
    useEffect(() => {
        if (!more) return undefined;
        const next = setTimeout(() => setShown(n => n + BATCH));
        return () => clearTimeout(next);
    }, [more, shown]);

    return (
        <div className="ap-verify-list">
            {order.slice(0, shown).map(i => (
                <Row key={ids[i]} row={reviews[i]} index={i} blocked={blocked(i)} spots={spots}
                    status={statusText(i)}
                    data={data?.(i)} onReview={onReview} extras={extras} />
            ))}
        </div>
    );
}
