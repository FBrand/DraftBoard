import React, { useState, useCallback } from 'react';
import useDraftState from './hooks/useDraftState';
import useBoardPlayers from './hooks/useBoardPlayers';
import DraftView from './components/DraftView';
import UdfaView from './components/UdfaView';
import ScoutingView from './components/ScoutingView';
import FreeAgencyView from './components/FreeAgencyView';
import RosterView from './components/RosterView';
import PlayerInfoModal from './components/PlayerInfoModal';
import Menu from './components/Menu';
import HelpModal from './components/HelpModal';
import SeasonModal from './components/SeasonModal';
import SyncStatus from './components/SyncStatus';
import SessionUser from './components/SessionUser';
import ManageExpertsModal from './components/ManageExpertsModal';
import { followSignedInSeason } from './utils/playerRegistry';
import { takeUpTeam } from './utils/team';
import { currentSeason, joinSeasonList, viewedSeason, setViewedSeason } from './utils/seasons';
import { createBoard, hasSharedBoard } from './utils/boardRegistry';
import { invalidateBoards } from './hooks/useBoardRankings';
import { editRefusal } from './utils/permissions';
import { onAuthChange } from './utils/auth';
import { dataReport } from './utils/session';
import DataProblems from './components/DataProblems';
import useStoreNotices from './hooks/useStoreNotices';
import useBoardAccess from './hooks/useBoardAccess';
import Toast from './components/Toast';
import { ConfirmDialog } from './components/Dialogs';
import { importSession, leftOut, sessionFilename } from './utils/appSession';
import { backupFile } from './utils/backupFile';
import RestoreDialog from './components/RestoreDialog';
import { choicesOf, inWords, oldAsBackup, oldOffers, oldQuestions } from './utils/oldBackup';
import TickedList from './components/TickedList';
import { isOldLocal } from './utils/oldLocal';
import { NO_BACKUP, canBackUp, noteBackup } from './utils/backup';
import { BackupDialog, BackupReminder, FileData } from './components/Backup';
import ResetDialog from './components/ResetDialog';
import { unidentified, withIds, withOwnIds } from './utils/sessionIds';
import { createRow } from './utils/reviewRow';
import ImportModal from './components/ImportModal';
import { wipeAppData } from './utils/appInit';
import useUrlParam from './hooks/useUrlParam';
import ErrorBoundary from './components/ErrorBoundary';
import { rememberPref } from './utils/prefs';
import { TEAM_CONFIG } from './constants';
import { downloadText } from './utils/download';

const TABS = [
  { id: 'fa', label: '💰 Free Agency' },
  { id: 'scouting', label: '🔎 Scouting' },
  { id: 'draft', label: '📋 Draft Board' },
  { id: 'udfa', label: '🪧 UDFA' },
  { id: 'roster', label: '🏈 Roster' },
];

/** Whether the file carries published data that could be shown instead. */
const holdsData = (text) => {
  try { return Object.keys(JSON.parse(text).data?.seasons ?? {}).length > 0; } catch { return false; }
};

/** The file, where it is one of the old local app. */
const oldFileOf = (text) => {
  try {
    const parsed = JSON.parse(text);
    return parsed.format === 'draftboard-session' && parsed.version === 1 && isOldLocal(parsed.data ?? {}) ? parsed : null;
  } catch {
    return null;
  }
};

// What an import has to say is shown after the reload it causes. A browser that
// blocks storage throws on touching it.
const keepSaid = (toast) => {
  try { sessionStorage.setItem('import_said', JSON.stringify(toast)); } catch { /* not said */ }
};
const takeSaid = () => {
  try {
    const said = sessionStorage.getItem('import_said');
    sessionStorage.removeItem('import_said');
    return JSON.parse(said);
  } catch {
    return null;
  }
};

/** The file, where it is a backup of the current layout. */
const backupOf = (text) => {
  try {
    const parsed = JSON.parse(text);
    return parsed.format === 'draftboard-session' && parsed.version === 2 ? parsed : null;
  } catch {
    return null;
  }
};

function App() {
  const {
    players,
    ourPicksLeft,
    draftedPlayers,
    yourPicks,
    currentPick,
    loading,
    loadedSeasonId,
    draftEditable,
    draftRefusal,
    independent,
    following,
    setIndependent,
    draftPlayer,
    swapPick,
    updateOurPicks,
    resetDraft,
    resetSignings,
    undoAction,
    undoDraft,
    signUndrafted,
    columnOrder,
    importDraftState
  } = useDraftState();

  // The active stage lives in the URL so a view can be linked to. localStorage
  // is only the fallback for "where was I last time", used when the URL says
  // nothing — a shared link always wins over the recipient's last session.
  const [helpOpen, setHelpOpen] = useState(false);
  const [seasonOpen, setSeasonOpen] = useState(false);
  const [seasonEpoch, setSeasonEpoch] = useState(0);
  const [expertsModalOpen, setExpertsModalOpen] = useState(false);
  const [report] = useState(dataReport);
  const [problemsOpen, setProblemsOpen] = useState(false);
  const [noData, setNoData] = useState(null);
  React.useEffect(() => { report?.failure().then(setNoData); }, [report]);
  // Offered where there is something to list, whichever store it comes from.
  const [hasProblems, setHasProblems] = useState(false);
  React.useEffect(() => { report?.list().then(found => setHasProblems(found.length > 0)); }, [report]);

  // Subscribed directly (not read once) so "Manage Experts…" appears the
  // moment sign-in actually resolves, rather than staying hidden until some
  // unrelated re-render happens to run after it. Free on a local build, same
  // as SessionUser's own subscription — onAuthChange never touches the SDK.
  const [authUser, setAuthUser] = useState(null);
  React.useEffect(() => onAuthChange(setAuthUser), []);
  const isExpertNow = !!authUser?.isAllowed;

  const activeTabRef = React.useRef(null);

  const [view, setViewParam] = useUrlParam(
    'view',
    localStorage.getItem('draft_board_view') || 'draft',
    TABS.map(t => t.id),
  );
  const setView = (id) => setViewParam(id);

  // Draft and UDFA show the selected board's placements (SPEC §3).
  const [boardPlayers, placePlayer, readAs, shownBoard] = useBoardPlayers(players, view, draftedPlayers);
  // Unranked players show in Scouting only, not on the draft boards or their lists.
  const rankedPlayers = React.useMemo(() => boardPlayers.filter(p => p.round != null), [boardPlayers]);

  React.useEffect(() => {
    if (loading || !authUser) return;
    followSignedInSeason().then(() => {
      joinSeasonList().catch(() => {});
      takeUpTeam().catch(() => {});
      // Signed in on an open page and found to work in another season than the
      // one it loaded: stages would disagree about which season this is.
      const mine = viewedSeason()?.id;
      if (!mine || !loadedSeasonId || mine === loadedSeasonId) return;
      // Kept, so the reloaded page starts there before anybody is known.
      setViewedSeason(mine);
      if (globalThis.__DB_TRACE) console.log(`[trace] reload: signed in to season ${mine}, loaded ${loadedSeasonId}`);
      window.location.reload();
    }).catch(() => {});
  }, [loading, authUser, loadedSeasonId]);

  useBoardAccess(loading, authUser, isExpertNow);

  // Cross-cutting info card (right-click / long-press on a card) outside
  // Scouting — Scouting has its own always-visible info panel, opened via
  // primary click, so this only gets wired into Draft/UDFA.
  const [infoPlayer, setInfoPlayer] = useState(null);

  const [toast, setToast] = useState(null);
  React.useEffect(() => {
    if (draftRefusal) setToast({ message: draftRefusal.message, tone: 'error' });
  }, [draftRefusal]);
  const dismissToast = useCallback(() => setToast(null), []);
  // Import replaces every stage's state at once, so it asks first. The file
  // is read before confirming — no point warning about an overwrite that a
  // corrupt file would fail anyway.
  const [pendingImport, setPendingImport] = useState(null);
  // Loading the current state throws away current work, so it confirms first.
  const [pendingInit, setPendingInit] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [seasonReset, setSeasonReset] = useState(false);

  React.useEffect(() => {
    rememberPref('draft_board_view', view);
  }, [view]);

  const unread = useStoreNotices(loading, setToast);

  /** `here`: only what the page holds, for when the database is out of reach. */
  const handleSessionExport = async ({ here = false } = {}) => {
    if (!canBackUp()) { setToast({ message: NO_BACKUP, tone: 'error' }); return; }
    setToast({ message: 'Reading everything for the file…' });
    try {
      const text = await backupFile({ here });
      downloadText(sessionFilename(), text, 'application/json');
      noteBackup();
      const { missing, read } = JSON.parse(text);
      // Parts an earlier file read are used again: say how old the oldest is.
      const oldest = Object.values(read ?? {}).sort()[0];
      const since = oldest && Date.now() - Date.parse(oldest) > 86_400_000 ? ` Some of it was read on ${new Date(oldest).toLocaleDateString()}.` : '';
      setToast(missing.length
        ? { message: `Exported, but not complete: ${missing.slice(0, 3).join(', ')}.`, tone: 'error' }
        : { message: `Backup downloaded.${since}`, tone: 'success' });
    } catch (err) {
      setToast({ message: `Could not write the file: ${err.message}`, tone: 'error' });
    }
  };
  const exportHere = () => handleSessionExport({ here: true });

  const handleSessionFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    if (oldFileOf(text)) { await openOldFile(file.name, text); return; }
    // No work is taken from such a file for an expert, so there is nobody to ask them about.
    const old = isExpertNow ? null : unidentified(text);
    // An expert's work is in the database: a backup is restored into it, place by place.
    if (!old && isExpertNow) {
      if (await openRestore(text)) return;
    }
    setPendingImport({ name: file.name, text, old });
  };

  /** The confirm a visitor gets, with what they may tick: nothing is ticked for them. */
  const offer = (pending, offers) => {
    setCorrect(false);
    setDrop(false);
    setPendingImport({ ...pending, corrections: offers.corrections, removed: Object.values(offers.removed).flat() });
  };

  /** A file of the old local app: whoever the app cannot match for certain is asked about first. */
  const openOldFile = async (name, raw) => {
    setToast({ message: 'Comparing the file with the published data…' });
    try {
      const text = withOwnIds(raw);
      const ask = await oldQuestions(oldFileOf(text));
      setToast(null);
      if (ask.rows.length) { setPendingImport({ name, text, old: { ...ask, oldLocal: true } }); return; }
      if (isExpertNow) await openRestore(text);
      else offer({ name, text }, ask.offers);
    } catch (err) {
      setToast({ message: `Could not read the file: ${err.message}`, tone: 'error' });
    }
  };

  /**
   * The guarded "new consensus" action — a shared (author-less) board, made
   * through the same createBoard() every other board uses, but only offered
   * (see isExpertNow && !hasSharedBoard() on the menu item below) and only
   * attempted while none already exists for the season. This is the only way to make one.
   */
  const handleCreateConsensus = async () => {
    if (hasSharedBoard()) return;
    const board = await createBoard({ label: 'Consensus' }).catch(err => setToast({ message: err.message, tone: 'error' }));
    if (!board) return;
    invalidateBoards();
    setSeasonEpoch(n => n + 1);
  };

  const [useData, setUseData] = useState(false);
  const [correct, setCorrect] = useState(false);
  const [drop, setDrop] = useState(false);
  const [restoring, setRestoring] = useState(null);
  React.useEffect(() => {
    const said = takeSaid();
    if (said) setToast(said);
  }, []);
  // For an expert only an older file gets as far as the confirm, and it brings no work.
  const settingsOnly = isExpertNow && pendingImport && leftOut(pendingImport.text);
  const restored = async ({ done, failed, unanswered }) => {
    setRestoring(null);
    // Stages hold what they read at mount: a reload shows what is there now.
    keepSaid({
      message: `Restored: ${done.join(', ') || 'nothing'}.${failed.length ? ` Not restored: ${failed.join('; ')}` : ''}${unanswered.length
        ? ` No answer for: ${unanswered.join(', ')}. It may still arrive; import the file again to check.` : ''}`,
      tone: failed.length || unanswered.length ? 'error' : 'success',
    });
    window.location.reload();
  };
  /** The list of places, where the file is a backup or the old app's. */
  const openRestore = async (text, choices) => {
    const backup = backupOf(text);
    if (backup) { setRestoring({ backup }); return true; }
    const old = oldFileOf(text);
    if (!old) return false;
    setToast({ message: 'Comparing the file with the database…' });
    try {
      setRestoring({ backup: await oldAsBackup(old, choices) });
    } catch (err) {
      setToast({ message: `Could not read the file: ${err.message}`, tone: 'error' });
    }
    return true;
  };

  const applySessionImport = async (reviewed) => {
    const { name, text, old, choices: answered } = pendingImport;
    setPendingImport(null);
    const choices = old?.oldLocal ? choicesOf(old.rows, reviewed) : answered;
    const file = old && !old.oldLocal ? withIds(text, reviewed) : text;
    // Asked about the names first, an expert then gets the list.
    if (old && isExpertNow && await openRestore(file, choices)) return;
    try {
      // A visitor is offered the corrections of those they have just named.
      const offers = old?.oldLocal ? oldOffers(oldFileOf(text), old.published, choices) : null;
      if (offers && (offers.corrections.length || Object.keys(offers.removed).length)) {
        offer({ name, text, choices }, offers);
        return;
      }
      const { said } = await importSession(file, { useData, choices, correct, drop });
      // Shown after the reload.
      if (said) keepSaid({ message: said, tone: 'success' });
      // Every stage keeps its state in its own hook/module, seeded from
      // localStorage at mount — a reload is the honest way to re-seed them
      // all rather than threading setters through five views.
      window.location.reload();
    } catch (err) {
      setToast({ message: err.message, tone: 'error' });
    }
  };

  // Keep the tab you are ON in view.
  //
  // The bar is wider than a phone screen and scrolls sideways, but it never
  // scrolled itself: measured at 390px, scrollLeft stayed 0 with 405px of
  // scrollable width, so Draft Board was cut in half and UDFA and Roster were
  // off screen entirely — the bar showed three stages you were NOT on, and
  // nothing to say where you were.
  //
  // 'nearest' so a tab already fully visible does not move, which means a
  // desktop scrolls nothing at all.
  React.useEffect(() => {
    activeTabRef.current?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }, [view]);

  const stageRefusal = editRefusal({ kind: 'stage' });

  return (
    <div className="app-container">
      {/* View switcher tabs — always first so it never shifts position when
          the active view changes, and never blocked by Draft's own loading
          state (only the Draft/Scouting views actually need `players`). */}
      <div className="view-tabbar">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            ref={view === id ? activeTabRef : null}
            onClick={() => setView(id)}
            className={`view-tab${view === id ? ' active' : ''}`}
          >{label}</button>
        ))}

        {/* Whole-app session lives here rather than in any one view — it
            spans all five stages, so it doesn't belong to any of them. The
            per-view CSV exports remain untouched in their own toolbars. */}
        <div className="view-tabbar-actions">
          {/* Next to Session rather than inside it: the guide is the one thing
              somebody reaches for when they do not yet know where anything is,
              so it should not be behind a menu. */}
          <button
            type="button"
            className="view-tab help-tab"
            onClick={() => setHelpOpen(true)}
            title="How this app works"
          >? Help</button>
          {/* "Session" named one of the things in here. It now also holds the
              season stack, which outlives any session — a session is what you
              have open, a season is what the work belongs to. */}
          {/* Only speaks up when there is something to say — see SyncStatus. */}
          <SyncStatus onExport={exportHere} />
          <FileData />
          <BackupReminder onOpen={() => setBackupOpen(true)} />
          {/* Silent on a local build and for a viewer who never signs in. */}
          <SessionUser />
          <Menu
            label="Manage"
            items={[
              isExpertNow
                ? { label: 'Manage Experts…', onClick: () => setExpertsModalOpen(true), title: 'View and add authorized experts' }
                : null,
              isExpertNow && !hasSharedBoard()
                ? { label: 'New Consensus Board', onClick: handleCreateConsensus, title: 'A shared board nobody owns individually — offered once, when the season has none yet' }
                : null,
              hasProblems ? { label: 'Data problems…', onClick: () => setProblemsOpen(true), title: 'What is wrong in the data files, for whoever keeps them' } : null,
              { label: 'Seasons…', onClick: () => setSeasonOpen(true), title: 'Switch season, roll over to a new one, or roll back' },
              { label: 'Backup…', onClick: () => setBackupOpen(true), title: 'Save or import a backup file' },
              // Of the season worked in only: an older one is a record.
              viewedSeason()?.id === currentSeason()?.id && viewedSeason()
                  && { label: 'Reset Season…', tone: 'danger', onClick: () => setSeasonReset(true), title: 'Your own work of this season, stage by stage' },
              { label: 'Discard my changes…', onClick: () => setPendingInit(true), title: 'Everything this browser keeps of its own; what is published stays' },
            ]}
          />
        </div>
      </div>

      {/* Keyed by stage, so leaving a broken one clears the message. */}
      <ErrorBoundary key={view} onExport={exportHere}>
      {/* Like Roster, doesn't gate on Draft's loading state — masterPlayers/
          draftedPlayers are only used for name-display metadata, same as
          RosterView, and work fine with whatever's available so far. */}
      {view === 'fa' && <FreeAgencyView masterPlayers={players} draftedPlayers={draftedPlayers} onInfoOpen={setInfoPlayer} />}

      {/* These three need the players. */}
      {loading && ['scouting', 'draft', 'udfa'].includes(view) && (
        <div className="loading">Loading {TEAM_CONFIG.nickname} Draft Board...</div>
      )}

      {!loading && view === 'scouting' && <ScoutingView key={seasonEpoch} players={players} columnOrder={columnOrder} />}

      {!loading && view === 'draft' && (
            <DraftView
              players={rankedPlayers}
              ourPicksLeft={ourPicksLeft}
              draftedPlayers={draftedPlayers}
              yourPicks={yourPicks}
              currentPick={currentPick}
              draftPlayer={draftPlayer}
              updateOurPicks={updateOurPicks}
              resetDraft={resetDraft}
              undoAction={undoDraft}
              swapPick={swapPick}
              independent={independent}
              following={following}
              setIndependent={setIndependent}
              draftEditable={draftEditable}
              columnOrder={columnOrder}
              importDraftState={importDraftState}
              signUndrafted={signUndrafted}
              placePlayer={placePlayer}
              readAs={readAs}
              boardId={shownBoard}
              onInfoOpen={setInfoPlayer}
            />
      )}

      {!loading && view === 'udfa' && (
            <UdfaView
              boardId={shownBoard}
              players={rankedPlayers}
              draftedPlayers={draftedPlayers}
              columnOrder={columnOrder}
              signUndrafted={signUndrafted}
              resetSignings={resetSignings}
              undoAction={undoAction}
              draftEditable={draftEditable}
              following={following}
              currentPick={currentPick}
              onInfoOpen={setInfoPlayer}
            />
      )}

      {view === 'roster' && (
        <RosterView masterPlayers={players} draftedPlayers={draftedPlayers} currentPick={currentPick} onInfoOpen={setInfoPlayer} />
      )}
      </ErrorBoundary>

      <PlayerInfoModal
        key={infoPlayer?.name ?? 'none'}
        player={infoPlayer}
        // Draft and UDFA are stages where the BOARD is the subject, so the
        // card edits opinions there. Roster and Free Agency look at one player
        // out of context and edit facts only.
        editsOpinions={view === 'draft' || view === 'udfa'}
        players={view === 'draft' || view === 'udfa' ? boardPlayers : players}
        onClose={() => setInfoPlayer(null)}
      />

      {pendingInit && (
        <ConfirmDialog
          title="Discard your changes?"
          message="Everything this browser keeps of its own is thrown away: your boards, charts, drafts and tags. What is published stays. Export first if you may want it back."
          confirmLabel="Discard"
          onConfirm={async () => { await wipeAppData(); window.location.reload(); }}
          onCancel={() => setPendingInit(false)}
        />
      )}

      {seasonReset && <ResetDialog title="Reset Season" seasonId={viewedSeason()?.id} onClose={() => setSeasonReset(false)} />}

      {backupOpen && <BackupDialog onDownload={handleSessionExport} onImport={handleSessionFile} onClose={() => setBackupOpen(false)} />}

      {pendingImport?.old && (
        <ImportModal
          title="Import backup?"
          rows={pendingImport.old.rows}
          review={rows => rows.map(r => ({
            ...r,
            review: createRow('session', { name: r.name, position: r.position, school: r.school },
              { draftYear: r.draftYear ?? '' }, pendingImport.old.players, pendingImport.old.players),
          }))}
          note={() => (pendingImport.old.oldLocal
            ? `These are the ones the app cannot match for certain. A line left out leaves that player out of what is imported.${
              // An expert gets the list of places next; for anybody else this is the last step.
              isExpertNow ? '' : ' Importing replaces your current draft, roster, free agency, and scouting data.'}`
            : 'These are the ones the file names without an id. Importing replaces your current draft, roster, free agency, and scouting data.')}
          mayRepeat={!pendingImport.old.oldLocal}
          onConfirm={applySessionImport}
          onCancel={() => setPendingImport(null)}
        />
      )}

      {restoring && <RestoreDialog file={restoring.backup} onDone={restored} onClose={() => setRestoring(null)} />}

      {pendingImport && !pendingImport.old && (
        <ConfirmDialog
          title="Import backup?"
          message={settingsOnly || `Restoring "${pendingImport.name}" replaces your current draft, roster, free agency, and scouting data. This cannot be undone. ${leftOut(pendingImport.text) ?? ''}`}
          confirmLabel={settingsOnly ? 'Import settings' : 'Replace everything'}
          onConfirm={() => applySessionImport()}
          onCancel={() => setPendingImport(null)}
        >
          {pendingImport.corrections?.length > 0 && (
            <>
              <label>
                <input type="checkbox" checked={correct} onChange={e => setCorrect(e.target.checked)} />{' '}
                Also take your player corrections from the old app:
              </label>
              <TickedList lines={pendingImport.corrections.map(inWords)} />
            </>
          )}
          {pendingImport.removed?.length > 0 && (
            <>
              <label>
                <input type="checkbox" checked={drop} onChange={e => setDrop(e.target.checked)} />{' '}
                Also remove the players you had removed:
              </label>
              <TickedList lines={pendingImport.removed.map(p => p.name)} />
            </>
          )}
          {holdsData(pendingImport.text) && (
            <label>
              <input type="checkbox" checked={useData} onChange={e => setUseData(e.target.checked)} />{' '}
              Show the file's published data too, instead of the current one
            </label>
          )}
        </ConfirmDialog>
      )}

      <Toast message={toast?.message} tone={toast?.tone} onDismiss={dismissToast} />
      <HelpModal isOpen={helpOpen} onClose={() => setHelpOpen(false)} />

      {/* The banner says WHY, because a stage that silently refuses to change
          looks broken. The reason comes from the same function the stores ask,
          so the explanation cannot drift from the rule. */}
      {/* Stays for as long as anything is missing: a passing notice leaves an
          empty app that says nothing. */}
      {unread && (
        <div className="season-banner">
          <span>Could not load from the database, so something is missing here.</span>
          <button type="button" className="action-pill" onClick={() => window.location.reload()}>Reload</button>
        </div>
      )}
      {noData && <div className="season-banner" role="alert"><span>{noData}</span></div>}
      {stageRefusal?.reason === 'unconfirmed' && (
        <div className="season-banner">
          <span>{stageRefusal.message}</span>
        </div>
      )}
      {stageRefusal?.reason === 'archived-season' && (
        <div className="season-banner">
          <span>
            {stageRefusal.message} Evaluations can still be added.
          </span>
          <button
            type="button"
            className="action-pill"
            onClick={() => { setViewedSeason(currentSeason()?.id); window.location.reload(); }}
          >Back to {currentSeason()?.year}</button>
        </div>
      )}

      <SeasonModal
        isOpen={seasonOpen}
        onClose={() => setSeasonOpen(false)}
        onChanged={() => setSeasonEpoch(n => n + 1)}
      />

      {report && <DataProblems report={report} isOpen={problemsOpen} onClose={() => setProblemsOpen(false)} />}

      <ManageExpertsModal
        isOpen={expertsModalOpen}
        onClose={() => setExpertsModalOpen(false)}
      />

    </div>
  );
}

export default App;
