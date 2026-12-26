import React, { useState } from 'react';
import { factsFor, setFacts, playerOf } from '../../utils/playerRegistry';
import { showSeason } from '../../utils/seasons';
import { pickIsLeads as heldByLead } from '../../utils/roles';

// Facts, not opinions: true whoever is looking, so they sit on the player's
// record and read the same on every board. League entry settles once; team and
// previous team say where he is and where he came from.
const FACT_FIELDS = [
    { key: 'draftYear', label: 'Draft Year', type: 'number', placeholder: '????', min: 1936 },
    { key: 'draftRound', label: 'Round', type: 'number', placeholder: '???' },
    { key: 'draftPick', label: 'Pick', type: 'number', placeholder: '???' },
    { key: 'team', label: 'Team', type: 'text', placeholder: '???' },
    { key: 'previousTeam', label: 'Previous Team', type: 'text', placeholder: '???' },
];

/** What is true of the player whoever is looking: how he entered the league and where he plays. */
export default function Facts({ playerId, locked }) {
    const [facts, setFactsState] = useState(() => factsFor(playerId));
    const record = playerOf(playerId);

    // Who was picked where is the lead drafter's to say (firestore.rules), so a
    // pick of the show's draft is not offered to anybody else.
    const show = showSeason();
    const pickIsLeads = heldByLead(record, show);
    const held = key => pickIsLeads && (key === 'draftPick' || (key === 'draftYear' && record.draftPick != null));

    const commitFact = (key, raw) => {
        setFacts(playerId, { [key]: raw });
        setFactsState(factsFor(playerId));
    };

    return (
        <div className="scouting-fact-grid">
            <div className="scouting-fact-header">
                Facts
                {locked ? (
                    facts.isUdfa === true && <span className="scouting-fact-badge">Undrafted</span>
                ) : (
                    <label className="scouting-udfa-toggle">
                        <input
                            type="checkbox"
                            checked={facts.isUdfa === true}
                            onChange={e => commitFact('isUdfa', e.target.checked || null)}
                        />
                        Undrafted
                    </label>
                )}
            </div>
            {FACT_FIELDS.map(f => {
                // An undrafted player has a year but no round and
                // no pick — nothing to type, so nothing to show.
                if (facts.isUdfa === true && (f.key === 'draftRound' || f.key === 'draftPick')) return null;
                const value = facts[f.key];
                // "Previous Team" empty is not a gap in the record,
                // it is the normal case: a player who has never
                // moved clubs has no previous team, and printing
                // "???" against him implies something is missing.
                // Only hidden while locked — unlocking is how you
                // record that he did move.
                if (locked && f.key === 'previousTeam' && (value == null || value === '')) return null;
                return (
                    <label key={f.key} className="scouting-fact-field">
                        <span>{f.label}</span>
                        {locked || held(f.key) ? (
                            <span className={`scouting-fact-value${value == null || value === '' ? ' unset' : ''}`}>
                                {value == null || value === '' ? f.placeholder : value}
                            </span>
                        ) : (
                            <input
                                type={f.type}
                                min={f.type === 'number' ? f.min ?? 1 : undefined}
                                value={value ?? ''}
                                placeholder={f.placeholder}
                                onChange={e => setFactsState(v => ({ ...v, [f.key]: e.target.value }))}
                                onBlur={e => commitFact(f.key, e.target.value)}
                            />
                        )}
                    </label>
                );
            })}
        </div>
    );
}
