import React, { useEffect, useState } from 'react';
import {
    getCompatible, setCompatible, formatPairs, DEFAULT_COMPATIBLE,
    getLineup, setLineup, defaultLineup, DEFAULT_GROUPS,
} from '../utils/positionTaxonomy';
import LineupMatrix from './LineupMatrix';
import useEscapeKey from '../hooks/useEscapeKey';
import {
    DEFAULT_POSITION_VALUE, getPositionValue, setPositionValue, setAthleticMatrixUrl,
    getSessionTeam, setSessionTeam, getGlobalTeam, setGlobalTeam, getRoundSizes, setRoundSizes,
    DEFAULT_COLUMN_ORDER, getColumnOrder, setColumnOrder,
} from '../utils/appSettings';
import { getAthleticMatrixUrl } from '../utils/appLinks';
import { amAdmin } from '../utils/people';

/**
 * Settings that belong to the tool rather than to a board.
 *
 * Both of these were already configurable — one from a hardcoded list nobody
 * could reach, the other from a URL parameter you had to know to construct.
 * Neither is per board on purpose: positional value is how the tool breaks
 * ties when an analyst hasn't spoken, and having it differ between boards
 * would make untouched boards disagree for reasons nobody chose.
 */
export default function SettingsModal({ isOpen, onClose, onChanged }) {
    const [positions, setPositions] = useState(() => getPositionValue().join(', '));
    const [compat, setCompat] = useState(() => formatPairs(getCompatible()));
    const [lineup, setTable] = useState(() => getLineup());
    const [matrixUrl, setMatrixUrl] = useState(() => getAthleticMatrixUrl());
    const [team, setTeam] = useState(() => getSessionTeam());
    const [shownTeam] = useState(team);
    const [showTeam, setShowTeam] = useState(() => getGlobalTeam());
    const [admin, setAdmin] = useState(false);
    useEffect(() => { amAdmin().then(setAdmin).catch(() => {}); }, []);
    const [rounds, setRounds] = useState(() => getRoundSizes().join(', '));
    const [columns, setColumns] = useState(() => getColumnOrder().join(', '));
    const [error, setError] = useState('');

    useEscapeKey(onClose, isOpen);
    if (!isOpen) return null;

    const save = () => {
        const result = setAthleticMatrixUrl(matrixUrl);
        if (!result.ok) {
            return setError('That link needs to be a full http:// or https:// address.');
        }
        setPositionValue(positions);
        setColumnOrder(columns);
        setCompatible(compat);
        setLineup(lineup);
        // Untouched, it stays the show's for somebody who never chose one.
        if (team !== shownTeam) setSessionTeam(team);
        if (admin && showTeam !== getGlobalTeam()) setGlobalTeam(showTeam);
        setRoundSizes(rounds);
        setError('');
        onChanged?.();
        onClose();
    };

    const resetPositions = () => setPositions(DEFAULT_POSITION_VALUE.join(', '));
    const resetCompatible = () => setCompat(formatPairs(DEFAULT_COMPATIBLE));

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-content app-settings" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h2>Settings</h2>
                    <button className="close-button" onClick={onClose}>&times;</button>
                </div>

                {error && <div className="ap-error">{error}</div>}

                <div className="settings-body">
                    <label className="settings-field">
                        <span className="settings-label">Team</span>
                        <span className="settings-hint">
                            Whose offseason this is. Everyone on the roster plays for them,
                            everyone drafted here is drafted by them, and a free-agent
                            candidate is somebody they might sign.
                        </span>
                        <input
                            type="text"
                            className="text-input"
                            value={team}
                            placeholder="KC"
                            onChange={e => setTeam(e.target.value)}
                        />
                    </label>

                    {admin && (
                        <label className="settings-field">
                            <span className="settings-label">Show's team</span>
                            <span className="settings-hint">
                                The live draft and what it writes for everybody. Experts start from it.
                            </span>
                            <input
                                type="text"
                                className="text-input show-team"
                                value={showTeam}
                                onChange={e => setShowTeam(e.target.value)}
                            />
                        </label>
                    )}

                    <label className="settings-field">
                        <span className="settings-label">Picks per round</span>
                        <span className="settings-hint">
                            One number per round. Compensatory picks make the rounds uneven
                            and move them every year, so a round cannot be worked out from a
                            pick number — this is what says which round a pick belongs to,
                            and where the draft ends.
                        </span>
                        <input
                            type="text"
                            className="text-input"
                            value={rounds}
                            placeholder="32, 32, 36, 40, 41, 35, 41"
                            onChange={e => setRounds(e.target.value)}
                        />
                        <span className="settings-hint">
                            {(() => {
                                const list = rounds.split(/[\s,]+/).map(n => parseInt(n, 10)).filter(Boolean);
                                const total = list.reduce((a, b) => a + b, 0);
                                return list.length
                                    ? `${list.length} rounds, ${total} picks — the draft ends at ${total}.`
                                    : 'Empty resets to the shipped order.';
                            })()}
                        </span>
                    </label>

                    <label className="settings-field">
                        <span className="settings-label">Who can fill whose slot</span>
                        <span className="settings-hint">
                            Pairs of positions that can stand in for each other, as
                            <code> OT/IOL</code>. A tackle who can play guard is a fact about
                            football, not about one player, so it is stated once here.
                            Used when placing somebody on a depth chart — never when working
                            out who he is.
                        </span>
                        <input
                            type="text"
                            className="text-input"
                            value={compat}
                            placeholder="OT/IOL, EDGE/DL"
                            onChange={e => setCompat(e.target.value)}
                        />
                        <button type="button" className="ap-link settings-reset" onClick={resetCompatible}>
                            Reset to the shipped pairs
                        </button>
                    </label>

                    <div className="settings-field">
                        <span className="settings-label">Where each name lines up</span>
                        <span className="settings-hint">
                            Tick the depth-chart spots a player filed under each name may
                            stand in. A group such as <code>OL</code> is a name ticked for
                            every line spot. This only decides placement, never who a
                            player is.
                        </span>
                        <LineupMatrix table={lineup} onChange={setTable} />
                        <button type="button" className="ap-link settings-reset" onClick={() => setTable(defaultLineup(DEFAULT_GROUPS))}>
                            Reset to the shipped table
                        </button>
                    </div>

                    <label className="settings-field">
                        <span className="settings-label">Positional value</span>
                        <span className="settings-hint">
                            Most valuable first. Decides the order of players nobody has placed
                            yet — dragging a player or typing his rank always wins over it.
                            Applies to every board.
                        </span>
                        <textarea
                            className="text-input settings-textarea"
                            rows={3}
                            value={positions}
                            onChange={e => setPositions(e.target.value)}
                        />
                        <button type="button" className="ap-link settings-reset" onClick={resetPositions}>
                            Reset to the shipped order
                        </button>
                    </label>

                    <label className="settings-field">
                        <span className="settings-label">Draft board columns</span>
                        <span className="settings-hint">
                            Left to right. A position not listed goes after these.
                        </span>
                        <input type="text" className="text-input" value={columns}
                            onChange={e => setColumns(e.target.value)} />
                        <button type="button" className="ap-link settings-reset"
                            onClick={() => setColumns(DEFAULT_COLUMN_ORDER.join(', '))}>
                            Reset to the shipped order
                        </button>
                    </label>

                    <label className="settings-field">
                        <span className="settings-label">Athletic Matrix link</span>
                        <span className="settings-hint">
                            Where the credit on a scouting card points. Leave empty for the default.
                        </span>
                        <input
                            type="url"
                            className="text-input"
                            value={matrixUrl}
                            placeholder="https://…"
                            onChange={e => setMatrixUrl(e.target.value)}
                        />
                    </label>
                </div>

                <div className="modal-actions ap-actions">
                    <div style={{ flex: 1 }} />
                    <button type="button" className="action-button secondary" onClick={onClose}>Cancel</button>
                    <button type="button" className="action-button primary" onClick={save}>Save</button>
                </div>
            </div>
        </div>
    );
}
