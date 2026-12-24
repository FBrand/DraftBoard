import React from 'react';
import { repeats, statusOf, unresolved } from '../utils/reviewRow';
import PlayerReview from './PlayerReview';

const STATUS = { perfect: 'already known', chosen: 'picked', new: 'new', open: 'choose who' };

/**
 * An import as a list of its rows with each one's status; the review element
 * edits the selected row. `children` sits under its fields.
 */
export default function ImportReview({ reviews, selected, onSelect, onReview, spots, onOpenPlayer, children }) {
    const repeatOf = repeats(reviews);
    const current = reviews[selected];

    return (
        <>
            <ul className="ap-verify-list">
                {reviews.map((row, i) => (
                    <li key={i}>
                        <button type="button" aria-current={i === selected}
                            className={`ap-item ${i === selected ? 'selected' : ''} ${unresolved(row, repeatOf[i]) ? 'blocked' : ''}`}
                            onClick={() => onSelect(i)}>
                            <span className="up-match-name">{row.fields.name || '(no name)'}</span>
                            <span className="up-match-meta">{[row.fields.position, row.fields.school, row.fields.spot].filter(Boolean).join(' · ')}</span>
                            <span className="ap-status">
                                {repeatOf[i] >= 0 ? `same as row ${repeatOf[i] + 1}` : STATUS[statusOf(row)]}
                            </span>
                        </button>
                    </li>
                ))}
            </ul>

            {current && (
                <div className="ap-detail" key={selected}>
                    <PlayerReview row={current} spots={spots} onOpenPlayer={onOpenPlayer}
                        onChange={next => onReview(selected, next)}>
                        {children}
                    </PlayerReview>
                </div>
            )}
        </>
    );
}
