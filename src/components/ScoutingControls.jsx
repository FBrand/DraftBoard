import { activeSeason } from '../utils/appSettings';
import React, { useRef, useState } from 'react';
import useEscapeKey from '../hooks/useEscapeKey';

import * as athleticMatrix from '../utils/athleticMatrix';
import { playerOf } from '../utils/playerRegistry';
import { inPool } from '../utils/seasonPlayers';
import { myVoice } from '../utils/evaluations';
import Identity from './card/Identity';
import Placement from './card/Placement';
import Facts from './card/Facts';
import Admin from './card/Admin';
import { VoiceNotes, RemarkList } from './card/Remarks';
import { NUMBER_FIELDS, LIST_FIELDS } from './card/fields';

// Player info/scouting panel. Two presentations of the same fields:
// variant="panel" (default) is Scouting's own persistent right-side column
// (matches Draft's LeftPanel/RightPanel convention) rather than the floating
// fixed-position overlay this used to be, which read as randomly parked in a
// corner regardless of what else was on screen. variant="modal" is the same
// content as a centered dialog — used outside Scouting (Draft/UDFA) where a
// right-click or long-press on any card opens this without a dedicated
// column to put it in; see PlayerInfoModal.jsx.
//
// Local numeric-input state intentionally resets when the selected player
// changes — the caller renders this with `key={player.name}` so React
// remounts it on selection change rather than syncing state via an effect
// (see https://react.dev/learn/you-might-not-need-an-effect).
export default function ScoutingControls({ player, entry, onChange, onClose, boardLabel, onPrevBoard, onNextBoard, variant = 'panel', readOnly = false, allVoiceNotes, onPlayerSave, onPlayerDelete, onEntryChange, onBoardPosition, remarks = [], seasons = [], onAddRemark, onRemoveRemark, remarksOpen = false }) {
    const playerId = player?.id ?? null;
    // Total Rank, Position Rank and Round.Group are the board's own
    // parameters, so they show the player's current values rather than blank
    // boxes — you're adjusting the real thing, not a field that merely sits
    // beside it. Rank and position rank are derived from the board's ordering
    // (boardRanking.js); typing a total rank moves the player, which
    // re-derives both. The athletic-matrix numbers have no source and stay
    // empty until filled in.
    // The matrix is a measurement of the player, so it lives in one shared
    // store rather than being copied onto each analyst's board.
    // Held in state, not read fresh each render: writing a score updates the
    // shared store, and the card has to re-render off that new value — the
    // Athletic Matrix credit line keys off it, and previously only appeared
    // after a remount.
    const [matrix, setMatrix] = useState(() => athleticMatrix.getScores(playerId));
    const [numbers, setNumbers] = useState({
        personalRank: player?.overallRank ?? '',
        positionRank: player?.positionRank ?? '',
        athleticMatrixTotal: matrix.total ?? '',
        athleticMatrixPosition: matrix.position ?? '',
    });
    // What each box held when last saved, or when the card opened.
    const saved = useRef(numbers);
    // The name, position and school are being corrected (Identity).
    const [editingBase, setEditingBase] = useState(false);
    // The card opened outside Scouting shows one analyst's take at a time and
    // starts locked. A pencil beside the pager unlocks THAT board's opinions,
    // so a correction can be made where the player is being looked at rather
    // than only where boards are built.
    const [editingOpinions, setEditingOpinions] = useState(false);
    // Which half of the card is editable depends on where it was opened.
    //
    // Scouting edits OPINIONS — tier, tag, remarks — and doesn't show facts at
    // all: a prospect has not entered the league, so a draft year or a team
    // means nothing while a board is being built.
    //
    // The card opened from Roster or Free Agency is the other way round. There
    // a player is somebody's actual player, so his facts are what you want to
    // correct, and the opinions are three analysts' and not yours to edit from
    // here.
    //
    // A roster slot knows a name and not much else — no school, and a position
    // that is the depth-chart row rather than the player's own. The record
    // fills in what the caller couldn't say.
    const record = playerOf(playerId);
    // A veteran on a roster is in no draft class: his position is a fact about
    // him, not a board's reading of a prospect.
    const prospect = !!entry || inPool(record, activeSeason()?.id);
    const shownPosition = (prospect
        ? entry?.position || player?.position || record?.position
        : record?.position || player?.position) || '';
    const shownSchool = player?.school || record?.school || '';

    // Scouting hands this to its own saveEntry, which can also move a player
    // by rank. The card opened elsewhere writes straight to the board it is
    // paged to — no rank moves there, because a rank is a position in an
    // ordering and the card is only showing one player.
    const commit = (patch) => {
        (onEntryChange ?? onChange)?.({
            // Already resolved above (id-first, falling back to a
            // no-create lookup by name+position) — the one place in this
            // component that knows who this card is about, so the entry
            // being saved carries it too instead of losing it one layer up.
            playerId: entry?.playerId ?? playerId,
            name: player.name,
            position: player.position,
            tag: entry?.tag ?? null,
            round: entry?.round ?? null,
            tier: entry?.tier ?? null,
            withinGroup: entry?.withinGroup ?? null,
            athleticMatrixTotal: entry?.athleticMatrixTotal ?? null,
            athleticMatrixPosition: entry?.athleticMatrixPosition ?? null,
            strengths: entry?.strengths ?? [],
            weaknesses: entry?.weaknesses ?? [],
            notes: entry?.notes ?? [],
            ...patch,
            updatedAt: new Date().toISOString(),
        });
    };

    // Round and tier are two stored numbers. rankings.csv fuses them into one
    // "1.3" column, but that form now lives only at the CSV boundary.
    // Matrix numbers are facts and go on the player's record; everything else
    // on this card belongs to the board being edited.
    const commitNumber = (field, raw) => {
        saved.current = { ...saved.current, [field.key]: raw };
        const value = raw === '' ? null : parseInt(raw, 10);
        if (field.key === 'athleticMatrixTotal') {
            athleticMatrix.setScore(playerId, 'total', value);
            setMatrix(m => ({ ...m, total: value }));
        } else if (field.key === 'athleticMatrixPosition') {
            athleticMatrix.setScore(playerId, 'position', value);
            setMatrix(m => ({ ...m, position: value }));
        } else {
            commit({ [field.key]: value });
        }
    };

    /**
     * Writes back anything typed but not yet committed, then closes.
     *
     * A number field commits on blur, and closing the card never produces one
     * — so stepping Total Rank with the arrows and pressing × threw the move
     * away without a word. Both exits go through here.
     */
    const closeCard = () => {
        NUMBER_FIELDS.forEach(f => {
            // Only what was typed: a rank can arrive after the card opened.
            if (!f.editable || String(numbers[f.key]) === String(saved.current[f.key])) return;
            const was = f.derived ? player?.[f.derived] : entry?.[f.key];
            const now = numbers[f.key];
            if (String(was ?? '') !== String(now ?? '')) commitNumber(f, now);
        });
        onClose?.();
    };

    // Only the modal presentation is dismissable — the panel variant is a
    // permanent column, not something Escape should blank out.
    useEscapeKey(closeCard, variant === 'modal' && !!player);

    if (!player) {
        if (variant === 'modal') return null;
        return (
            <div className="side-panel right-panel">
                <h3 className="panel-title">Player Info</h3>
                <div className="scouting-empty">Select a player to view or edit scouting notes.</div>
            </div>
        );
    }

    // Every player is editable, not only the ones added in the app — a name
    // misspelt in a rankings file is just as wrong as one misheard on air, and
    // the analyst shouldn't have to know where a player came from to fix him.
    // The pencil unlocks whichever half of the card this view owns: opinions
    // in Scouting, facts in Roster and Free Agency. Both start read-only —
    // these cards are looked at far more often than they are corrected, and a
    // grid of live inputs invites a stray keystroke during a broadcast.
    const canEditBase = readOnly ? !!playerId : !!onPlayerSave;
    const canEditOpinions = readOnly && !!onEntryChange && !canEditBase;
    const factsLocked = readOnly && !editingBase && !editingOpinions;
    // Scouting is always live; elsewhere the pencil decides.
    // One pencil unlocks whatever this stage lets you change. On Draft and
    // UDFA that is the opinions too; on the Roster there are none to unlock,
    // so the same gesture just opens the facts and the remarks.
    const opinionsLive = !readOnly || (editingBase || editingOpinions) && !!onEntryChange;
    // Remarks are writable, but not by default on a card you opened to look
    // something up. The Roster and Free Agency cards are read first and
    // written to rarely, and a text box sitting open on a broadcast is one
    // stray click away from a note nobody meant to leave. The pencil is the
    // same gesture that unlocks everything else here.
    // ONE edit mode on this card. There were two pencils — one by the name for
    // facts, one further down for the take — and they looked identical, so
    // clicking the obvious one unlocked the facts and left the evaluations
    // stubbornly read-only. Whichever is showing now unlocks the whole card.
    const cardEditing = editingBase || editingOpinions;
    // Remarks are the person's and not the board's: `remarksOpen` keeps them writable on a locked one.
    const canWriteRemarks = !!onAddRemark && (remarksOpen || !readOnly || cardEditing);
    // Only when there is no base pencil to do the job — two identical ✎
    // glyphs governing different halves of one card is how this went wrong
    // the first time.

    // Read-only cards show only what's actually filled in, so an untouched
    // player would otherwise render as an empty box with no explanation.
    // Only counts things an analyst actually entered. Total and position rank
    // are excluded on purpose: they're derived, so every player on a board has
    // them and they say nothing about whether anyone has looked at this player.
    // Read-only cards pull remarks from every board, so "nothing here yet"
    // has to account for all of them, not just the one being paged to.
    // A screen that passes no voices still has your own to show on a card one only reads.
    const voices = allVoiceNotes ?? [{ voiceId: myVoice(), label: 'You', remarks }];
    const anyVoiceHasNotes = voices.some(b => b.remarks?.length);

    const hasAnyContent = !!(
        anyVoiceHasNotes || (entry && (
            entry.tag ||
            entry.athleticMatrixTotal != null ||
            entry.athleticMatrixPosition != null ||
            remarks.length
        ))
    );

    const content = (
        <div className={variant === 'modal' ? 'side-panel right-panel scouting-modal-box' : 'side-panel right-panel'}>
            <Identity player={player} playerId={playerId} boardLabel={boardLabel} readOnly={readOnly}
                position={shownPosition} school={shownSchool} prospect={prospect}
                canEdit={canEditBase} editing={editingBase} setEditing={setEditingBase}
                onPlayerSave={onPlayerSave} onBoardPosition={onBoardPosition} onClose={closeCard} />

            {boardLabel && (
                <div className="scouting-board-pager">
                    <button type="button" onClick={onPrevBoard} aria-label="Previous board">‹</button>
                    <span>{boardLabel}'s Evaluation</span>
                    <button type="button" onClick={onNextBoard} aria-label="Next board">›</button>
                </div>
            )}

            <div className="panel-content scroll-container">
                {canEditOpinions && (
                    <div className="scouting-opinion-toolbar">
                        <span className="scouting-prospect-note">
                            {boardLabel ? `${boardLabel}'s take` : 'Evaluation'}
                        </span>
                        <button
                            type="button"
                            className={`scouting-edit-btn ${editingOpinions ? 'active' : ''}`}
                            title={editingOpinions ? 'Done editing this take' : 'Edit this take'}
                            aria-label="Edit this take"
                            onClick={() => setEditingOpinions(v => !v)}
                        >{editingOpinions ? '✓' : '✎'}</button>
                    </div>
                )}

                <Placement player={player} entry={entry} live={opinionsLive} commit={commit} matrix={matrix}
                    numbers={numbers} setNumbers={setNumbers} commitNumber={commitNumber} />

                {readOnly && playerId && <Facts playerId={playerId} locked={factsLocked} />}

                {/* Writing a remark is not the same permission as re-ranking a
                    player. Remarks belong to the author, not the board, and a
                    veteran who was never in a draft class has no placement to
                    edit but plenty worth saying about him — so the lists are
                    editable whenever there is a handler, whatever the opinion
                    lock is doing. Without a handler they stay a read-only
                    summary of what every board has said. */}
                {!canWriteRemarks ? <VoiceNotes voices={voices} seasons={seasons} /> : LIST_FIELDS.map(f => (
                    <RemarkList
                        key={f.kind}
                        kind={f.kind}
                        label={f.label}
                        symbol={f.symbol}
                        cls={f.cls}
                        remarks={remarks}
                        seasons={seasons}
                        onAdd={onAddRemark}
                        onRemove={onRemoveRemark}
                        readOnly={!onAddRemark}
                    />
                ))}

                {/* Everybody else. Your own remarks are the editable lists
                    directly above, so showing your voice again here would
                    print each of your notes twice. This filtered by the ACTIVE
                    BOARD before, which is not the same question and got it
                    wrong both ways: on somebody else's board your own notes
                    were duplicated, and on your own board the board author's
                    notes were hidden even when that was not you. */}
                {canWriteRemarks && allVoiceNotes?.length ? (
                    <VoiceNotes
                        voices={allVoiceNotes.filter(v => v.voiceId !== myVoice())}
                        seasons={seasons}
                    />
                ) : null}

                {/* Editing only. Removing a player, or wiping what you have
                    said about him, is not something a card you opened to read
                    should offer. */}
                {canEditBase && (!readOnly || cardEditing) && (
                    <Admin player={player} remarks={remarks} commit={commit} canClear={!!(readOnly ? onEntryChange : onChange)}
                        onRemoveRemark={onRemoveRemark} onPlayerDelete={onPlayerDelete} />
                )}

                {readOnly && !hasAnyContent && (
                    <div className="scouting-empty">
                        Not scouted yet — add notes in the Scouting tab.
                    </div>
                )}
            </div>
        </div>
    );

    if (variant === 'modal') {
        return (
            <div className="modal-overlay" onClick={onClose}>
                <div onClick={e => e.stopPropagation()}>{content}</div>
            </div>
        );
    }
    return content;
}
