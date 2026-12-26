import React, { useState, useRef, useCallback } from 'react';
import Toast from './Toast';
import { viewedSeason } from '../utils/seasons';
import { serializeDraftState, deserializeDraftState, getExportFilename } from '../utils/sessionSerializer';
import TopPanelDraft from './TopPanel_Draft';
import LeftPanel from './LeftPanel';
import CenterBoard from './CenterBoard';
import RightPanel from './RightPanel';
import BottomPanel from './BottomPanel';
import PicksModal from './PicksModal';
import UnrankedModal from './UnrankedModal';
import { ConfirmDialog } from './Dialogs';
import ImportModal from './ImportModal';
import { picksFrom, reviewPickRows } from '../utils/picksImport';
import { draftYear } from '../utils/appSettings';
import { ensureAllPlayers } from '../utils/seasonPlayers';
import { isDraftComplete, isUndraftedSigning, isDraftPick } from '../utils/draftPhase';
import usePlayerTags from '../hooks/usePlayerTags';
import { rememberPref } from '../utils/prefs';

// Owns all Draft-view-local UI state (focus mode, sidebar toggles, modals) —
// previously lived at App level, which doesn't scale as more top-level
// stages get added. Pure hoist of App.jsx's old `view === 'draft'` branch;
// no behavior change.
export default function DraftView({
    players, ourPicksLeft, draftedPlayers, yourPicks, currentPick, remotePicks,
    isLiveSync, canLiveSync, toggleLiveSync, draftPlayer, updateOurPicks,
    resetDraft, undoAction, swapPick, draftEditable, independent, following, setIndependent, columnOrder, importDraftState, onInfoOpen, signUndrafted, placePlayer, readAs,
}) {
    const [isModalOpen, setIsModalOpen] = useState(false);
    const tagFor = usePlayerTags();
    const [isUnrankedModalOpen, setIsUnrankedModalOpen] = useState(false);
    // The board is editable during a draft for the same reason Scouting's is:
    // a player rises on Friday night and the board has to say so before you
    // are on the clock. Off by default — mid-draft, a stray drag is expensive.
    const [boardEditable, setBoardEditable] = useState(false);
    const [confirmReset, setConfirmReset] = useState(false);
    const [swapAt, setSwapAt] = useState(null);
    const [hint, setHint] = useState(null);
    const dismissHint = useCallback(() => setHint(null), []);
    // A click that did nothing would look like a fault.
    const pick = following
        ? () => setHint('You are following the live draft. Choose “Draft on your own” to pick.')
        : draftPlayer;
    const picksFileRef = useRef(null);

    const handleSavePicks = () => {
        const csv = serializeDraftState(draftedPlayers, ourPicksLeft);
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = getExportFilename();
        a.click();
        URL.revokeObjectURL(url);
    };

    const handleLoadPicks = () => picksFileRef.current?.click();

    // An import is a proposal: every pick is reviewed before anything is stored.
    const [pendingPicks, setPendingPicks] = useState(null);
    const handlePicksFile = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const imported = deserializeDraftState(await file.text());
            if (imported.draftedPlayers.length) {
                await ensureAllPlayers();
                setPendingPicks(imported);
            } else if (imported.ourPicksLeft.length) importDraftState(imported);
        } catch { /* a bad file should not take the draft down mid-broadcast */ }
        e.target.value = '';
    };
    const applyPicks = (reviewed) => {
        importDraftState({ ...pendingPicks, draftedPlayers: picksFrom(reviewed) });
        setPendingPicks(null);
    };
    // Once the draft is over there are no picks left to spend, so clicking a
    // player opens the sign dialog prefilled with him instead of recording a
    // phantom pick at 258. UnrankedModal has supported `initialPlayer` for a
    // long time; nothing had ever passed it.
    const [signPlayer, setSignPlayer] = useState(null);
    const draftComplete = isDraftComplete(currentPick);
    const [isFocusMode, setIsFocusMode] = useState(() => {
        const saved = localStorage.getItem('draft_board_focus');
        return saved === 'true';
    });
    const [showLeftSidebar, setShowLeftSidebar] = useState(false);
    const [showRightSidebar, setShowRightSidebar] = useState(false);

    React.useEffect(() => {
        rememberPref('draft_board_focus', isFocusMode);
    }, [isFocusMode]);

    const currentPickData = remotePicks.find(p => p.overall === currentPick);
    const currentPickStatus = currentPickData?.status ? currentPickData.status.replace(/_/g, ' ') : 'NOW DRAFTING';

    return (
        <div className={`draft-view-shell${isFocusMode ? ' focus-mode' : ''}`}>
            <TopPanelDraft
                currentPick={currentPick}
                currentPickStatus={currentPickStatus}
                draftComplete={draftComplete}
                ourPicksLeft={ourPicksLeft}
                seasonId={viewedSeason()?.id ?? null}
                onUndo={undoAction}
                onUpdatePicks={() => setIsModalOpen(true)}
                onReset={() => setConfirmReset(true)}
                onDraftUnranked={() => setIsUnrankedModalOpen(true)}
                onSavePicks={handleSavePicks}
                onLoadPicks={handleLoadPicks}
                boardEditable={boardEditable}
                boardOpen={!!readAs}
                draftEditable={draftEditable}
                independent={independent}
                onIndependent={setIndependent}
                onToggleBoardEdit={() => setBoardEditable(v => !v)}
                isLiveSync={isLiveSync}
                canLiveSync={canLiveSync}
                toggleLiveSync={toggleLiveSync}
                isFocusMode={isFocusMode}
                onToggleFocus={() => setIsFocusMode(f => !f)}
                onSetFocus={setIsFocusMode}
            />

            {!isFocusMode && (
                <>
                    <button
                        className={`sidebar-toggle toggle-left ${showLeftSidebar && !isFocusMode ? 'active' : ''}`}
                        onClick={() => setShowLeftSidebar(!showLeftSidebar)}
                        aria-label="Toggle Rankings"
                    >
                        {showLeftSidebar ? '✕' : '📊'}
                    </button>
                    <button
                        className={`sidebar-toggle toggle-right ${showRightSidebar && !isFocusMode ? 'active' : ''}`}
                        onClick={() => setShowRightSidebar(!showRightSidebar)}
                        aria-label="Toggle Picks"
                    >
                        {showRightSidebar ? '✕' : '🕒'}
                    </button>
                </>
            )}

            <div className="main-layout">
                <div className={`left-sidebar-wrapper ${showLeftSidebar && !isFocusMode ? 'mobile-open' : ''}`}>
                    {!isFocusMode && (
                        <LeftPanel
                            players={players}
                            onDraft={draftComplete ? setSignPlayer : pick}
                            onInfoOpen={onInfoOpen}
                            tagFor={tagFor}
                        />
                    )}
                </div>

                <CenterBoard
                    players={players}
                    // While the draft runs, a click drafts. Once it is over
                    // there is nothing left to draft, so a click asks who he
                    // is — it used to open a UDFA signing form, which belongs
                    // to the UDFA stage and not to a board you are reading.
                    onAction={draftComplete ? onInfoOpen : pick}
                    columnOrder={columnOrder}
                    isFocusMode={isFocusMode}
                    onInfoOpen={onInfoOpen}
                    tagFor={tagFor}
                    editable={boardEditable && draftEditable && !!readAs}
                    onPlace={placePlayer}
                    // Drafted means drafted. A player signed as a UDFA went
                    // undrafted, so he stays available here.
                    takenTest={isDraftPick}
                    // A drafted player stays on the board, dimmed, so a run on
                    // a position is visible as it happens.
                    showTaken
                />

                <div className={`right-sidebar-wrapper ${showRightSidebar && !isFocusMode ? 'mobile-open' : ''}`}>
                    {!isFocusMode && (
                        <RightPanel
                            remotePicks={remotePicks}
                            draftedPlayers={draftedPlayers}
                            currentPick={currentPick}
                            onInfoOpen={onInfoOpen}
                            onSwap={draftEditable ? setSwapAt : undefined}
                        />
                    )}
                </div>
            </div>

            {/* Picks only. A UDFA is a signing and belongs to the UDFA stage,
                which has its own panel for them. */}
            {!isFocusMode && <BottomPanel yourPicks={yourPicks.filter(p => !isUndraftedSigning(p))} onInfoOpen={onInfoOpen} />}

            <PicksModal
                key={`picks-${isModalOpen}`}
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
                initialPicks={ourPicksLeft}
                onSave={updateOurPicks}
            />

            <UnrankedModal
                key={`swap-${swapAt}`}
                isOpen={swapAt != null}
                onClose={() => setSwapAt(null)}
                onDraft={player => swapPick(swapAt, player)}
                mode="swap"
                onReadAs={readAs}
                pick={swapAt}
                takenIds={new Set(draftedPlayers.map(p => p.playerId ?? p.id))}
            />

            <Toast message={hint} onDismiss={dismissHint} />

            {confirmReset && (
                <ConfirmDialog
                    title="Reset the draft?"
                    message={`This clears the pick from ${draftedPlayers.length} ${draftedPlayers.length === 1 ? 'player' : 'players'}. It cannot be undone.`}
                    confirmLabel="Reset draft"
                    onConfirm={() => { resetDraft(); setConfirmReset(false); }}
                    onCancel={() => setConfirmReset(false)}
                />
            )}

            {/* Prefilled with the clicked player, post-draft only. */}
            <input type="file" accept=".csv" ref={picksFileRef} onChange={handlePicksFile} hidden />

            <UnrankedModal
                key={`sign-${signPlayer?.name ?? 'none'}`}
                isOpen={!!signPlayer}
                onClose={() => setSignPlayer(null)}
                onDraft={signUndrafted}
                mode="postdraft"
                initialPlayer={signPlayer}
            />

            {pendingPicks && (
                <ImportModal title="Load these picks?" rows={pendingPicks.draftedPlayers}
                    review={rows => reviewPickRows(rows, draftYear())}
                    note={() => 'It replaces the picks in this draft.'}
                    onConfirm={applyPicks} onCancel={() => setPendingPicks(null)} />
            )}

            <UnrankedModal
                key={`unranked-${isUnrankedModalOpen}`}
                isOpen={isUnrankedModalOpen}
                onClose={() => setIsUnrankedModalOpen(false)}
                onDraft={draftComplete ? signUndrafted : draftPlayer}
                mode={draftComplete ? 'postdraft' : 'draft'}
                onReadAs={readAs}
            />
        </div>
    );
}
