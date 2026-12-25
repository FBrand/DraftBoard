import { ensureAllPlayers } from '../utils/seasonPlayers';
import React, { useState, useEffect } from 'react';
import useEscapeKey from '../hooks/useEscapeKey';
import { byId, createPlayer, fillBlanks } from '../utils/playerRegistry';
import { draftYear as classYear, getSessionTeam } from '../utils/appSettings';
import { createRow, refresh, edit, isPlayer, statusOf } from '../utils/reviewRow';
import PlayerReview from './PlayerReview';

// mode: 'draft' | 'swap' | 'roster' | 'postdraft' | 'candidate'
// 'draft'     → draft board during the draft: Name+Pos, Draft
// 'roster'    → roster view, whenever: how a player joins THIS team, which is
//               by signing or by trade. Signing a UDFA belongs to the UDFA
//               stage; offering it here made the roster modal look like that
//               stage rather than this one.
// 'postdraft' → the UDFA stage: Sign UDFA / Invite. Deliberately NOT "Sign
//               FA" — this is the undrafted stage, and a veteran free agent
//               signed here would be recorded as though he had just come out
//               of college. Signing a veteran belongs to Roster, which has it.
// 'candidate' → free agency: a player you might acquire, and HOW you would
//               acquire him, because that is the whole question at this stage
//               — a free agent costs money and a trade costs picks. The verb
//               differs from 'roster': FA records who you are considering, it
//               does not sign anybody.
const PRESET = { draft: 'draft', swap: 'draft', postdraft: 'udfa', roster: 'roster', candidate: 'roster' };

// Only a move between clubs has somewhere the player came from.
const MOVED_CLUBS = new Set(['FA', 'TR']);

function openRow(mode, player) {
    const preset = PRESET[mode];
    const own = player?.id ? byId(player.id) : null;
    const entered = {
        id: player?.id ?? null,
        name: player?.name || '',
        position: player?.position || '',
        school: player?.school || own?.school || '',
    };
    if (preset === 'udfa') entered.team = player?.team || getSessionTeam();
    if (preset === 'roster') {
        entered.previousTeam = player?.previousTeam || '';
        entered.draftYear = player?.draftYear || '';
        entered.draftRound = player?.draftRound || '';
    }
    const fixed = preset === 'roster' ? { team: getSessionTeam() } : { draftYear: classYear() };
    return createRow(preset, entered, fixed);
}

const UnrankedModal = ({ isOpen, onClose, onDraft, mode = 'draft', initialPlayer = null, rosterRows = [], pick = null, takenIds = null, onReadAs = null }) => {
    const [row, setRow] = useState(() => openRow(mode, initialPlayer));
    // Somebody outside this season's pool must be found, not added twice.
    // Nothing is submitted until the search covers every player.
    const [everyone, setEveryone] = useState(false);
    useEffect(() => {
        if (!isOpen) return;
        ensureAllPlayers().then(() => { setEveryone(true); setRow(refresh); }, () => setEveryone(false));
    }, [isOpen]);
    const [rowError, setRowError] = useState(null);

    useEscapeKey(onClose, isOpen);

    if (!isOpen) return null;

    // The dropdown exists where a depth chart does. The draft and UDFA forms
    // are about entering the league, not about standing somewhere.
    const asksForRow = rosterRows.length > 0;
    const rowLabels = rosterRows.map(r => r.label);
    const matchesARow = (p) => rowLabels.some(l => l.toUpperCase() === String(p).trim().toUpperCase());

    const f = row.fields;
    const text = key => String(f[key] ?? '').trim();
    const name = text('name');
    // Either field alone is enough and fills the other.
    const playsAs = (text('position') || text('spot')).toUpperCase();
    // A swap cannot bring in somebody who already holds a pick.
    const taken = isPlayer(row) && !!takenIds?.has(row.choice);
    const disabled = !everyone || !name || !playsAs || statusOf(row) === 'open' || taken;

    const submit = (suffix = '', clubOverride) => {
        if (disabled) return;

        const standsAt = text('spot') || (matchesARow(playsAs) ? playsAs : '');
        if (asksForRow && !standsAt) {
            // The one case the app cannot answer: a position no row is called.
            // Left open on purpose — closing it and guessing a row is how a
            // tackle ended up wherever the alphabet put him.
            setRowError(`Nothing on the depth chart is called "${playsAs}". Pick where he lines up.`);
            return;
        }
        const club = String(clubOverride ?? f.team ?? getSessionTeam()).trim().toUpperCase();
        const school = text('school');
        const previousTeam = text('previousTeam').toUpperCase();
        const draftYear = parseInt(f.draftYear, 10);
        const draftRound = parseInt(f.draftRound, 10);
        if (isPlayer(row)) fillBlanks(row.choice, { position: text('position'), school });
        // A free agency target has not moved: his club stays what it is.
        const target = mode === 'candidate';
        const moved = MOVED_CLUBS.has(suffix) && previousTeam
            && !(target && previousTeam === byId(row.choice)?.team);
        // The record this is about: the one picked, or a new one.
        const id = isPlayer(row) ? row.choice : createPlayer({ name, position: playsAs, school, draftYear });
        onDraft({
            id,
            name,
            // What he plays, which is his — it goes on his record.
            position: playsAs,
            // Where he stands, which belongs to this depth chart.
            ...(standsAt ? { rosterRow: standsAt.toUpperCase() } : {}),
            ...(school ? { school } : {}),
            // How he arrived is passed alongside the name, not inside it.
            arrival: suffix || null,
            // Blank is meaningful in the UDFA stage: signed, but not yet
            // assigned to a club. Passing '' says that; omitting the key
            // would let the caller fall back to the session team.
            ...(target ? {} : club ? { team: club } : (mode === 'postdraft' ? { team: '' } : {})),
            ...(moved ? { previousTeam } : {}),
            ...(row.preset === 'roster' && draftYear ? { draftYear } : {}),
            ...(draftRound ? { draftRound } : {}),
            overallRank: 999,
            round: null,
            tier: null,
            isUnranked: true,
        });
        const readAs = text('positionOverride').toUpperCase();
        if (readAs) onReadAs?.({ id, name }, readAs);
        onClose();
    };

    const titles = { swap: `Swap Pick #${pick}`, draft: 'Draft Unranked Player', roster: 'Add Player', postdraft: 'Sign Player', candidate: 'Add Candidate' };

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-content" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h2>{titles[mode]}</h2>
                    <button className="close-button" onClick={onClose}>&times;</button>
                </div>
                <form onSubmit={e => { e.preventDefault(); submit(); }} className="picks-form">
                    {!everyone && <div className="up-matches-label">Checking who is already known…</div>}
                    <PlayerReview row={row} spots={rowLabels} without={onReadAs ? null : 'positionOverride'}
                        spotError={rowError && <div className="ap-error">{rowError}</div>}
                        onChange={next => { setRow(next); setRowError(null); }} />
                    {taken && <div className="ap-error">He already has a pick.</div>}
                    <div className="modal-actions" style={{ marginTop: 20 }}>
                        {(mode === 'swap' || mode === 'draft') && (
                            <div style={{ display: 'flex', gap: 10 }}>
                                <button type="button" className="action-button secondary" style={{ flex: 1 }} onClick={onClose}>Cancel</button>
                                <button type="submit" className="action-button primary" style={{ flex: 1 }} disabled={disabled}>{mode === 'swap' ? 'Swap' : 'Draft'}</button>
                            </div>
                        )}
                        {mode === 'candidate' && (
                            <div style={{ display: 'flex', gap: 10 }}>
                                <button type="button" className="action-button primary" style={{ flex: 1 }} disabled={disabled} onClick={() => submit('FA')}>Add as FA Target</button>
                                <button type="button" className="action-button secondary" style={{ flex: 1 }} disabled={disabled} onClick={() => submit('TR')}>Add as Trade Target</button>
                            </div>
                        )}
                        {mode === 'roster' && (
                            <div style={{ display: 'flex', gap: 10 }}>
                                <button type="button" className="action-button primary" style={{ flex: 1 }} disabled={disabled} onClick={() => submit('FA')}>Sign FA</button>
                                <button type="button" className="action-button secondary" style={{ flex: 1 }} disabled={disabled} onClick={() => submit('TR')}>Trade</button>
                            </div>
                        )}
                        {mode === 'postdraft' && (
                            <div style={{ display: 'flex', gap: 10 }}>
                                <button type="button" className="action-button primary" style={{ flex: 1, background: 'var(--chiefs-gold)', color: '#000' }} disabled={disabled} onClick={() => submit('UDFA')}>Sign UDFA</button>
                                <button type="button" className="action-button secondary" style={{ flex: 1 }} disabled={disabled}
                                    title="Signed, but not assigned to a club yet"
                                    onClick={() => { setRow(edit(row, 'team', '')); submit('UDFA', ''); }}>Sign · No Team</button>
                                <button type="button" className="action-button secondary" style={{ flex: 1 }} disabled={disabled} onClick={() => submit('INV')}>Minicamp Invite</button>
                            </div>
                        )}
                    </div>
                </form>
            </div>
        </div>
    );
};

export default UnrankedModal;
