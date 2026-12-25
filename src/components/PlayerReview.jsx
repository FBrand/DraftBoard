import React, { useCallback, useState } from 'react';
import CandidateCard from './CandidateCard';
import PositionInput from './PositionInput';
import { NEW, PRESETS, choose, edit, statusOf } from '../utils/reviewRow';

const FIELDS = [
    ['name', 'Player Name', { placeholder: 'e.g. John Doe', autoFocus: true, autoComplete: 'off' }],
    ['position', 'Position', { placeholder: 'e.g. LB' }],
    ['positionOverride', 'Position on this board', { placeholder: 'only if you see him elsewhere' }],
    ['spot', 'Roster Position', {}],
    ['school', 'School', { placeholder: 'e.g. Indiana' }],
    ['draftYear', 'Draft Year', { type: 'number', min: 1936, placeholder: 'e.g. 2024' }],
    ['draftRound', 'Round', { type: 'number', min: 1, placeholder: 'e.g. 3 — blank if undrafted' }],
    ['pickNumber', 'Pick', {}],
    ['previousTeam', 'Previous Team', { placeholder: 'e.g. LV — where he came from' }],
    ['team', 'Team', { placeholder: 'blank: signed, no team yet' }],
];

// In a list a field has no label beside it, so its placeholder says it in a word.
const SHORT = {
    position: 'Pos', positionOverride: 'Board pos', draftYear: 'Year', draftRound: 'Rd',
    pickNumber: 'Pick', previousTeam: 'From', team: 'Team',
};

const about = p => [p.position, p.school, p.team, p.draftYear && `draft ${p.draftYear}`]
    .filter(Boolean).join(' · ');

/**
 * Review, confirmation and data entry for one incoming player: who it might be
 * on top, the data below. `row` comes from utils/reviewRow and goes back changed.
 */
export default function PlayerReview({ row, onChange, spots = [], without = null, compact = false, head = null, children }) {
    const status = statusOf(row);
    const [shown, setShown] = useState(null);
    const closeCard = useCallback(() => setShown(null), []);
    const paired = !!PRESETS[row.preset].spot && spots.length > 0;
    const field = (name) => {
        const [key, label, props] = FIELDS.find(f => f[0] === name);
        const mode = key === without ? null : PRESETS[row.preset][key];
        const value = row.fields[key] ?? '';
        if (!mode || (mode === 'fixed' && value === '')) return null;
        const Field = key === 'position' || key === 'positionOverride' ? PositionInput : 'input';
        const Group = compact ? React.Fragment : 'div';
        return (
            <Group key={key} {...(compact ? {} : { className: 'form-group' })}>
                {!compact && <label>{label}</label>}
                {key === 'spot' ? (
                    <select className="text-input" aria-label={label} value={value}
                        onChange={e => onChange(edit(row, key, e.target.value))}>
                        <option value="">— where he lines up —</option>
                        {spots.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                ) : (
                    <Field className={`text-input ap-f-${key}`} type="text" aria-label={label} {...props}
                        {...(compact ? { placeholder: SHORT[key] ?? label, title: label, autoFocus: false } : {})}
                        value={value} readOnly={mode === 'fixed'}
                        onChange={e => onChange(edit(row, key, e.target.value))} />
                )}
            </Group>
        );
    };
    const option = (id, content) => (
        <button type="button" role="option" aria-selected={row.choice === id}
            className={`up-match ${row.choice === id ? 'chosen' : ''}`}
            disabled={row.locked && row.choice !== id}
            onClick={() => onChange(choose(row, id))}>
            {content}
        </button>
    );

    const candidates = (
        <div className="up-matches review-candidates" role="listbox" aria-label="Who is this">
                {option(NEW, <span className="up-match-name">New player</span>)}
                {row.matches.map(({ player, percent }) => (
                    <div key={player.id} className="review-candidate">
                        {option(player.id, (
                            <>
                                <span className="up-match-name">{player.name}</span>
                                <span className="up-match-meta">{about(player)}</span>
                                <span className="up-match-meta review-percent">{percent}%</span>
                            </>
                        ))}
                        <button type="button" className="ap-link" onClick={() => setShown(player)}>Card</button>
                    </div>
                ))}
        </div>
    );
    const card = shown && <CandidateCard player={shown} onClose={closeCard} />;

    // One line of fields, for a list of many. Who it might be shows only where
    // there is somebody it might be.
    if (compact) {
        return (
            <>
                <div className="ap-row ap-row-base">
                    {FIELDS.map(([key]) => field(key))}
                    {head}
                </div>
                {status !== 'perfect' && row.matches.length > 0 && candidates}
                {children}
                {card}
            </>
        );
    }

    return (
        <div className="review">
            {candidates}
            {status === 'perfect' && <div className="up-linked">A perfect match already exists.</div>}
            {status === 'open' && <div className="up-linked">Pick the player, or “New player”.</div>}

            {FIELDS.map(([key]) => {
                if (key !== 'position' || !paired) return key === 'spot' ? null : field(key);
                return (
                    <div className="up-position-pair" key={key}>
                        {field('position')}
                        {field('spot')}
                        <p className="up-position-hint">Either one is enough — the empty one takes the other's value.</p>
                    </div>
                );
            })}
            {children}
            {card}
        </div>
    );
}
