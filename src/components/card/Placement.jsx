import React, { useState } from 'react';
import { PLAYER_TAGS } from '../../utils/playerTags';
import { getAthleticMatrixUrl } from '../../utils/appLinks';
import { NUMBER_FIELDS } from './fields';

// Shared with the board markers so a tag looks the same wherever it appears.
const TAGS = PLAYER_TAGS.map(t => ({ id: t.id, label: `${t.symbol} ${t.label}` }));

/**
 * Where the board puts him: tag, round and tier, ranks and the matrix numbers.
 * The numbers are the card's state, which saves what was typed when it closes.
 */
export default function Placement({ player, entry, live, commit, matrix, numbers, setNumbers, commitNumber }) {
    // Round and tier are two stored numbers; rankings.csv fuses them into one
    // "1.3" column, but that form lives only at the CSV boundary.
    const [roundVal, setRoundVal] = useState(entry?.round ?? player.round ?? '');
    const [tierVal, setTierVal] = useState(entry?.tier ?? player.tier ?? '');
    const commitGroup = (r, t) => {
        const round = String(r ?? '').trim();
        const tier = String(t ?? '').trim();
        if (!round) return commit({ round: null, tier: null });
        commit({ round: parseInt(round, 10), tier: tier ? parseInt(tier, 10) : null });
    };

    // Attribution where the data is shown, rather than an advert on every card.
    const hasMatrixValues = matrix.total != null || matrix.position != null;

    return (
        <>
        {!live ? (
            entry?.tag && (
                <div className="scouting-controls-tags">
                    <span className="scouting-tag-btn active scouting-tag-static">
                        {TAGS.find(t => t.id === entry.tag)?.label ?? entry.tag}
                    </span>
                </div>
            )
        ) : (
            <div className="scouting-controls-tags">
                {TAGS.map(t => (
                    <button
                        key={t.id}
                        className={`scouting-tag-btn ${entry?.tag === t.id ? 'active' : ''}`}
                        onClick={() => commit({ tag: entry?.tag === t.id ? null : t.id })}
                    >{t.label}</button>
                ))}
            </div>
        )}

        {!live ? (
            // Round.Group is omitted when locked — it's a
            // board-building control, not a read-out. The four numbers
            // always show, falling back to "?" so an unevaluated
            // player reads as "not rated yet" rather than silently
            // dropping the field.
            <div className="scouting-readonly-grid">
                {NUMBER_FIELDS.map(f => {
                    // Total and position rank are derived from the
                    // board's ordering, so a player nobody has tiered
                    // has neither — they read as unknown rather than
                    // as the worst rank on the board.
                    const val = f.derived
                        ? player[f.derived]
                        : f.key === 'athleticMatrixTotal' ? matrix.total
                        : f.key === 'athleticMatrixPosition' ? matrix.position
                        : entry?.[f.key];
                    const isSet = val != null && val !== '' && val !== '-';
                    // A matrix score is a measurement somebody took.
                    // Nobody having taken it is not a missing value to
                    // be chased — most players are never tested — so an
                    // empty matrix row is dropped rather than printing
                    // "???" twice on every card. The ranks stay, because
                    // an unranked player IS a fact about this board.
                    if (!isSet && f.key.startsWith('athleticMatrix')) return null;
                    return (
                        <div key={f.key} className="scouting-readonly-field">
                            <span className="scouting-readonly-label">{f.label}</span>
                            <span className={`scouting-readonly-value${isSet ? '' : ' unset'}`}>
                                {isSet ? val : '???'}
                            </span>
                        </div>
                    );
                })}
            </div>
        ) : (
            <>
                <div className="scouting-group-fields">
                    <label className="scouting-group-field">
                        Round
                        <input
                            type="number"
                            min="1"
                            value={roundVal}
                            placeholder="???"
                            onChange={e => setRoundVal(e.target.value)}
                            onBlur={() => commitGroup(roundVal, tierVal)}
                        />
                    </label>
                    <label className="scouting-group-field">
                        Tier
                        <input
                            type="number"
                            min="1"
                            value={tierVal}
                            placeholder="???"
                            onChange={e => setTierVal(e.target.value)}
                            onBlur={() => commitGroup(roundVal, tierVal)}
                        />
                    </label>
                </div>

                <div className="scouting-number-grid">
                    {NUMBER_FIELDS.map(f => (
                        <label key={f.key}>
                            {f.label}
                            {f.editable ? (
                                <input
                                    type="number"
                                    min="1"
                                    value={numbers[f.key]}
                                    placeholder={f.derived ? '???' : ''}
                                    onChange={e => setNumbers(n => ({ ...n, [f.key]: e.target.value }))}
                                    onBlur={() => commitNumber(f, numbers[f.key])}
                                />
                            ) : (
                                // Position rank is purely derived from the
                                // board's ordering — there's nothing to type.
                                <span className="scouting-derived-value" title="Derived from this board's order">
                                    {player[f.derived] ?? '???'}
                                </span>
                            )}
                        </label>
                    ))}
                </div>
            </>
        )}

        {hasMatrixValues && (
            <a
                className="scouting-matrix-credit"
                href={getAthleticMatrixUrl()}
                target="_blank"
                rel="noopener noreferrer"
            >
                Get your Athletic Matrix copy here.
            </a>
        )}
        </>
    );
}
