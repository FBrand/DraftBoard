import { useState } from 'react';
import useUrlParam from './useUrlParam';
import ResetDialog from '../components/ResetDialog';
import { TextPromptDialog, ConfirmDialog } from '../components/Dialogs';
import { boardById, renameBoard, claimBoard, orphanBoard, deleteBoard, isOwnBoard } from '../utils/boardRegistry';
import { currentSeason, viewedSeason } from '../utils/seasons';
import { isAdminEmail } from '../utils/people';
import { isExpert, getCurrentUser } from '../utils/permissions';

export const isAdmin = () => isAdminEmail(getCurrentUser()?.email);

/**
 * The scouting bar's menu and what only it opens: `items` for the Menu, and
 * `windows` to draw where the view's other windows are.
 */
export default function useBoardMenu({ activeBoard, boards, readOnly, claimable, hiddenCount,
    onRestoreAll, onExport, maintainer, onNewBoard, onSettings, onChanged, onDeleted, onError }) {
    // The board asked about before it is deleted.
    const [doomed, setDoomed] = useState(null);
    const [, setHelp] = useUrlParam('help', '');
    const [resetting, setResetting] = useState(false);
    const [renaming, setRenaming] = useState(null);

    const handleDeleteBoard = async () => {
        const { id } = doomed;
        setDoomed(null);
        try {
            await deleteBoard(id);
        } catch (err) {
            onError(err.message);
            return;
        }
        onDeleted();
    };

    /**
     * Claim/orphan — the board/author ownership model from BUGS.md. Both
     * take the caller's own uid explicitly (getCurrentUser()?.id) rather
     * than boardRegistry reading auth.js itself: boardRegistry is imported
     * by permissions.js, which auth.js also feeds, and closing that into a
     * cycle isn't worth it for one id. boardById/authorOf read the live
     * repository directly, not the board list — onChanged() below only forces
     * the re-render.
     */
    const handleClaimBoard = async () => {
        const result = await claimBoard(activeBoard, getCurrentUser()?.id ?? null, { admin: isAdmin() });
        if (!result.ok) return;
        onChanged();
    };

    const handleOrphanBoard = async () => {
        const result = await orphanBoard(activeBoard, getCurrentUser()?.id ?? null);
        if (!result.ok) return;
        onChanged();
    };

    const items = [
        // Only a personal board has an owner. Claim is offered when it is up
        // for grabs, from the cached invites; the rules decide.
        isExpert() && boardById(activeBoard)?.authorId && (
            boardById(activeBoard)?.ownerId === getCurrentUser()?.id
                ? { label: 'Release Board Ownership', onClick: handleOrphanBoard, title: 'Any expert can claim it again afterward' }
                : claimable && { label: 'Claim This Board', onClick: handleClaimBoard, title: boardById(activeBoard)?.ownerId
                    ? 'The expert who held this board no longer has access' : 'Nobody owns this board yet' }
        ),
        maintainer.claim && { label: 'Maintain shared board', onClick: maintainer.claim, title: 'Only its maintainer edits it' },
        maintainer.release && { label: 'Release shared board', onClick: maintainer.release },
        maintainer.releaseTheirs && { label: 'Release their role', onClick: maintainer.releaseTheirs, title: 'For a maintainer who is away' },
        !readOnly && (isExpert() || boardById(activeBoard)?.madeHere) && boardById(activeBoard)
            && { label: 'Rename Board', onClick: () => setRenaming(activeBoard) },
        { label: 'Export Board CSV', onClick: onExport, title: 'The whole board, editable in Sheets and importable again' },
        // Into the season worked in only: an older board's places are that year's.
        ...(viewedSeason()?.id === currentSeason()?.id ? [
            { label: 'New Board', onClick: () => onNewBoard(''), title: 'Empty, from a CSV file or from another board' },
            boardById(activeBoard) && { label: 'Copy this board', onClick: () => onNewBoard(activeBoard), title: 'A board of your own that starts as this one' },
            isOwnBoard(boardById(activeBoard)) && { label: 'Delete this board', tone: 'danger', onClick: () => setDoomed(boardById(activeBoard)) },
        ] : []),
        viewedSeason()?.id === currentSeason()?.id && boards.some(isOwnBoard)
            && { label: 'Reset Scouting', tone: 'danger', onClick: () => setResetting(true) },
        { label: 'Settings', onClick: onSettings, title: 'Positional value and the Athletic Matrix link — shared by every board' },
        ...(hiddenCount ? [{
            label: `Restore ${hiddenCount} Removed Player${hiddenCount === 1 ? '' : 's'}`,
            onClick: onRestoreAll,
            title: 'Bring back players removed from every board',
        }] : []),
        { label: 'Help', onClick: () => setHelp('scouting') },
    ];

    const windows = (
        <>
            {renaming && (
                <TextPromptDialog
                    title="Rename board"
                    submitLabel="Rename"
                    initialValue={boardById(renaming)?.label ?? ''}
                    onCancel={() => setRenaming(null)}
                    onSubmit={(label) => {
                        renameBoard(renaming, label);
                        onChanged();
                        setRenaming(null);
                    }}
                />
            )}

            {doomed && (
                <ConfirmDialog
                    title={`Delete "${doomed.label}"?`}
                    message="Its ranking and tags will be removed."
                    confirmLabel="Delete"
                    onConfirm={handleDeleteBoard}
                    onCancel={() => setDoomed(null)}
                />
            )}

            {resetting && (
                <ResetDialog title="Reset scouting?" message="Your boards of this season are replaced by one empty board."
                    seasonId={viewedSeason()?.id} stage="scouting" onClose={() => setResetting(false)} />
            )}
        </>
    );

    return { items, windows };
}
