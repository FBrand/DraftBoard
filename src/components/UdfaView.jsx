import React, { useState, useMemo, useCallback } from 'react';
import useBoardChoice from '../hooks/useBoardChoice';
import useUrlParam from '../hooks/useUrlParam';
import BoardSwitcher from './BoardSwitcher';
import CenterBoard from './CenterBoard';
import PlayerCard from './PlayerCard';
import UnrankedModal from './UnrankedModal';
import ResetDialog from './ResetDialog';
import { signingsQuestion } from '../utils/reset';
import Menu from './Menu';
import usePlayerTags from '../hooks/usePlayerTags';
import { isDraftComplete, isUndraftedSigning } from '../utils/draftPhase';
import { getSessionTeam } from '../utils/appSettings';
import { formatUdfaList, parseUdfaList, reviewUdfaRows, signingsFrom } from '../utils/udfaList';
import { ensureAllPlayers } from '../utils/seasonPlayers';
import ImportModal from './ImportModal';
import Toast from './Toast';
import { downloadText } from '../utils/download';
import { readCsvFile } from '../utils/csvFile';

// UDFA reuses the exact board-grid Draft uses (see CenterBoard.jsx) — "who's
// left" is already what its default Normal view (isFocusMode=false) shows,
// since that filters to undrafted players.
//
// Signing goes through useDraftState's signUndrafted, NOT draftPlayer. It
// looked like the same action, but draftPlayer stamps the current pick number
// and advances the draft, so clicking a UDFA card mid-draft consumed a real
// pick and recorded the signing in draft order.
export default function UdfaView({ players, draftedPlayers, columnOrder, signUndrafted, resetSignings, undoAction, draftEditable, following, currentPick, onInfoOpen, boardId }) {
    const [isUnrankedOpen, setIsUnrankedOpen] = useState(false);
    // Clicking a card used to sign him outright. A signing records a team and
    // a league-entry fact, and doing that on one click — during a broadcast,
    // on a board you are scrolling — is a keystroke away from a signing
    // nobody meant. It opens the same modal Draft uses, prefilled.
    const [signPlayer, setSignPlayer] = useState(null);
    const [resetting, setResetting] = useState(false);
    const [, setHelp] = useUrlParam('help', '');
    const tagFor = usePlayerTags(boardId);
    const team = getSessionTeam();

    // OUR undrafted signings, not the league's. The counter read every team's,
    // so it climbed while you signed nobody — and the players it was counting
    // were nowhere on this screen, because the board shows who is LEFT.
    const signed = useMemo(
        () => draftedPlayers.filter(p => isUndraftedSigning(p) && p.draftedByUs),
        [draftedPlayers],
    );

    const exportSigned = () => {
        downloadText(`udfa_${team.toLowerCase()}.csv`, formatUdfaList(signed));
    };

    // An import is a proposal: every row is reviewed before anybody is signed.
    const [pendingImport, setPendingImport] = useState(null);
    const [toast, setToast] = useState(null);
    const dismissToast = useCallback(() => setToast(null), []);
    const importSigned = async (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file || !signUndrafted) return;
        const rows = parseUdfaList(await readCsvFile(file).catch(() => ''));
        if (!rows.length) {
            setToast({ message: 'No players found in that file. It needs a name column.', tone: 'error' });
            return;
        }
        await ensureAllPlayers();
        setPendingImport(rows);
    };

    const applyImport = (reviewed) => {
        // The same path the button uses, so a signing records the same facts.
        signUndrafted(signingsFrom(reviewed));
        setPendingImport(null);
    };

    // A player is undrafted only once the draft is over, so signing is held
    // back until then. The board stays visible and browsable in the meantime —
    // seeing who is likely to go undrafted is exactly what you want beforehand
    // — but clicking a card can't record a signing.
    const draftComplete = isDraftComplete(currentPick);

    const { boards, activeId, choose } = useBoardChoice();

    return (
        <div className="roster-view">
            <div className="top-panel">
                <div className="roster-brand">
                    <span className="roster-brand-name">UDFA</span>
                    <span className="roster-brand-sub">SIGN UNDRAFTED FREE AGENTS</span>
                </div>

                <div style={{ width: '20px' }} />

                <BoardSwitcher
                    boards={boards}
                    activeId={activeId}
                    onSelect={choose}
                />

                <div style={{ flex: 1 }} />

                <div className="roster-counters">
                    <div className="roster-counter">
                        <div className="roster-counter-label">{team} UDFA SIGNED</div>
                        <div className="roster-counter-value">{signed.length}</div>
                    </div>
                </div>

                <div className="top-actions">
                    {(!draftComplete || following) && (
                        <span className="udfa-locked-note" title={draftComplete
                            ? 'You are following the official draft. To sign, choose “Run private Draft” in the Draft Board’s More menu.'
                            : `Signing opens when the draft ends; it is on pick ${currentPick}.`}>
                            {draftComplete ? 'Following official draft' : 'Opens after the draft'}
                        </span>
                    )}
                    <button
                        onClick={() => setIsUnrankedOpen(true)}
                        className="action-pill"
                        disabled={!draftComplete || !draftEditable}
                    >+ Sign Unranked Player</button>
                    {/* Signing goes through the draft's own history, so it was
                        always undoable — this view just never offered it. */}
                    <button
                        onClick={undoAction}
                        disabled={!draftEditable}
                        className="action-pill undo-pill"
                        title="Undo the last signing"
                    >Undo</button>
                    <Menu items={[
                        { label: 'Export Signed UDFAs', onClick: exportSigned, title: 'name, position, school, team' },
                        draftEditable && { label: 'Import Signed UDFAs', file: { accept: '.csv', onFile: importSigned }, title: 'Signs everyone in the file, the same way the button does' },
                        draftEditable && draftedPlayers.some(isUndraftedSigning)
                            && { label: 'Reset UDFA Signings', tone: 'danger', onClick: () => setResetting(true) },
                        { label: 'Help', onClick: () => setHelp('udfa') },
                    ]} />
                </div>
            </div>
            <div className="udfa-body">
            <CenterBoard
                players={players}
                onAction={draftComplete && draftEditable ? setSignPlayer : undefined}
                columnOrder={columnOrder}
                isFocusMode={false}
                onInfoOpen={onInfoOpen}
                tagFor={tagFor}
            />

            <div className="udfa-signed-panel">
                <div className="sg-panel-header">
                    <span>Signed</span>
                    <span className="sg-group-count">{signed.length}</span>
                </div>
                <div className="sg-panel-hint">{team} · undrafted</div>
                <div className="sg-panel-body scroll-container">
                    {signed.length === 0
                        ? <div className="scouting-empty">Nobody signed yet.</div>
                        : signed.map(p => (
                            <div key={p.playerId ?? p.id ?? p.name} className="udfa-signed-card">
                                <PlayerCard
                                    player={p}
                                    onClick={() => onInfoOpen?.(p)}
                                    onInfoOpen={onInfoOpen}
                                    tag={tagFor?.(p.name, p) ?? null}
                                    alwaysClickable
                                    hideDraftedStyle
                                    noStrikethrough
                                    slim
                                />
                            </div>
                        ))}
                </div>
            </div>
            </div>

            {resetting && (
                <ResetDialog title="Reset UDFA signings?"
                    message={signingsQuestion(draftedPlayers)}
                    onReset={resetSignings} onClose={() => setResetting(false)} />
            )}

            <Toast message={toast?.message} tone={toast?.tone} onDismiss={dismissToast} />

            {pendingImport && (
                <ImportModal title="Sign these players?" rows={pendingImport} review={reviewUdfaRows}
                    onConfirm={applyImport} onCancel={() => setPendingImport(null)} />
            )}

            <UnrankedModal
                key={`udfa-sign-${signPlayer?.name ?? 'none'}`}
                isOpen={!!signPlayer}
                onClose={() => setSignPlayer(null)}
                onDraft={signUndrafted}
                mode="postdraft"
                initialPlayer={signPlayer}
            />

            <UnrankedModal
                key={`udfa-unranked-${isUnrankedOpen}`}
                isOpen={isUnrankedOpen}
                onClose={() => setIsUnrankedOpen(false)}
                onDraft={signUndrafted}
                mode="postdraft"
            />
        </div>
    );
}
