import React, { useState } from 'react';
import DataProblems from '../components/DataProblems';
import { ConfirmDialog, TextPromptDialog } from '../components/Dialogs';
import ManageExpertsModal from '../components/ManageExpertsModal';
import ResetDialog from '../components/ResetDialog';
import SeasonModal from '../components/SeasonModal';
import { wipeAppData } from '../utils/appInit';
import { createBoard, hasSharedBoard } from '../utils/boardRegistry';
import { NAME_LENGTH, renameAuthor, voiceName } from '../utils/people';
import { getCurrentUser } from '../utils/permissions';
import { currentSeason, viewedSeason } from '../utils/seasons';
import { invalidateBoards } from './useBoardRankings';

/**
 * The Manage menu and what only it opens: `items` for the Menu, and `windows`.
 * `onBackup` opens the Backup window, which the reminder opens too.
 */
export default function useManageMenu({ isExpertNow, report, onBackup, onChanged, onError }) {
  const [seasonOpen, setSeasonOpen] = useState(false);
  const [expertsModalOpen, setExpertsModalOpen] = useState(false);
  const [problemsOpen, setProblemsOpen] = useState(false);
  // Offered where there is something to list, whichever store it comes from.
  const [hasProblems, setHasProblems] = useState(false);
  React.useEffect(() => { report?.list().then(found => setHasProblems(found.length > 0)); }, [report]);

  // Loading the current state throws away current work, so it confirms first.
  const [pendingInit, setPendingInit] = useState(false);
  const [seasonReset, setSeasonReset] = useState(false);

  /**
   * The guarded "new consensus" action — a shared (author-less) board, made
   * through the same createBoard() every other board uses, but only offered
   * (see isExpertNow && !hasSharedBoard() on the menu item below) and only
   * attempted while none already exists for the season. This is the only way to make one.
   */
  const handleCreateConsensus = async () => {
    if (hasSharedBoard()) return;
    const board = await createBoard({ label: 'Consensus' }).catch(err => onError(err.message));
    if (!board) return;
    invalidateBoards();
    onChanged();
  };

  const [naming, setNaming] = useState(false);
  const [nameError, setNameError] = useState(null);
  const closeName = () => { setNaming(false); setNameError(null); };
  const saveName = async (name) => {
    setNameError(null);
    try {
      if (!await renameAuthor(getCurrentUser()?.id, name)) throw new Error('Your profile is not there yet. Reload and try again.');
      closeName();
    } catch (err) {
      setNameError(err.message);
    }
  };

  const items = [
    isExpertNow
      ? { label: 'Your Name…', onClick: () => setNaming(true), title: 'What others see you called' }
      : null,
    isExpertNow
      ? { label: 'Manage Experts…', onClick: () => setExpertsModalOpen(true), title: 'View and add authorized experts' }
      : null,
    isExpertNow && !hasSharedBoard()
      ? { label: 'New Consensus Board', onClick: handleCreateConsensus, title: 'A shared board nobody owns individually — offered once, when the season has none yet' }
      : null,
    hasProblems ? { label: 'Data problems…', onClick: () => setProblemsOpen(true), title: 'What is wrong in the data files, for whoever keeps them' } : null,
    { label: 'Seasons…', onClick: () => setSeasonOpen(true), title: 'Switch season, roll over to a new one, or roll back' },
    { label: 'Backup…', onClick: onBackup, title: 'Save or import a backup file' },
    // Of the season worked in only: an older one is a record.
    viewedSeason()?.id === currentSeason()?.id && viewedSeason()
        && { label: 'Reset Season…', tone: 'danger', onClick: () => setSeasonReset(true), title: 'Your own work of this season, stage by stage' },
    { label: 'Discard my changes…', onClick: () => setPendingInit(true), title: 'Everything this browser keeps of its own; what is published stays' },
  ];

  const windows = (
    <>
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

      <SeasonModal
        isOpen={seasonOpen}
        onClose={() => setSeasonOpen(false)}
        onChanged={onChanged}
      />

      {report && <DataProblems report={report} isOpen={problemsOpen} onClose={() => setProblemsOpen(false)} />}

      {naming && (
        <TextPromptDialog title="Your name" submitLabel="Save" initialValue={voiceName(getCurrentUser()?.id) ?? ''}
          maxLength={NAME_LENGTH} error={nameError} onSubmit={saveName} onCancel={closeName} />
      )}

      <ManageExpertsModal
        isOpen={expertsModalOpen}
        onClose={() => setExpertsModalOpen(false)}
      />
    </>
  );

  return { items, windows };
}
