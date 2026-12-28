import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import Toast from './Toast';
import MaintainerControl from './MaintainerControl';
import ScoutingGroupedList, { UnmatchedList } from './ScoutingGroupedList';
import { GROUPINGS } from '../utils/grouping';
import ScoutingControls from './ScoutingControls';
import ScoutingLeftPanel from './ScoutingLeftPanel';
import BoardSwitcher from './BoardSwitcher';
import { rowsFromBoardFile } from '../utils/boardImport';
import CreateBoardModal from './CreateBoardModal';
import ResetDialog from './ResetDialog';
import * as scoutingState from '../utils/scoutingState';
import useScoutingLayout from '../hooks/useScoutingLayout';
import Menu from './Menu';
import { exportBoardCSV } from '../utils/boardCsv';
import { rankBoard } from '../utils/boardRanking';
import { applyEntry, reorder, addPlayers, renameOnBoards } from '../utils/boardEdits';
import { useBoardList, useBoardStates } from '../hooks/useScoutingBoards';
import useBoardRankings, { invalidatePools, invalidateBoards } from '../hooks/useBoardRankings';
import useUrlParam from '../hooks/useUrlParam';
import { PLAYER_TAGS } from '../utils/playerTags';
import AddProspectsModal from './AddProspectsModal';
import SettingsModal from './SettingsModal';
import { TextPromptDialog, ConfirmDialog } from './Dialogs';
import { ensureAllPlayers } from '../utils/seasonPlayers';
import { addProspect, deletePlayer, restorePlayers, hiddenPlayers, toPoolPlayer } from '../utils/prospects';
import { twinOf } from '../utils/matchPlayer';
import * as athleticMatrix from '../utils/athleticMatrix';
import * as playerRegistry from '../utils/playerRegistry';

import { createBoard, mayViewBoard, boardBySlug, boardById, renameBoard, claimBoard, orphanBoard, setBoardVisibility, boardClaimableBy, deleteBoard, isOwnBoard } from '../utils/boardRegistry';
import { listSeasons, currentSeason, viewedSeason } from '../utils/seasons';
import { followAdmins, followInvites, isAdminEmail, openPeople, signedInExperts } from '../utils/people';
import { playerKey } from '../utils/playerKey';
import { canEdit, isExpert, getCurrentUser } from '../utils/permissions';
import { myVoice, remarksFor, addRemark, addRemarks, saidAbout, removeRemark, openEvaluations, remarkPaths, remarksRead } from '../utils/evaluations';
import { downloadText } from '../utils/download';
import { readCsvFile } from '../utils/csvFile';
import useStoreChanges from '../hooks/useStoreChanges';
import { MAINTAINERS } from '../utils/roles';

const TAG_FILTERS = [
    { id: 'all', label: 'All' },
    ...PLAYER_TAGS.map(t => ({ id: t.id, label: `${t.symbol} ${t.label}` })),
    { id: 'untagged', label: 'Untagged' },
    // Unranked is a filter like any other — "nobody has placed him" is a state
    // to filter on, not a second axis. It was a separate toggle that could be
    // combined with a tag, which sounds flexible and in practice just made two
    // controls that looked alike behave differently.
    { id: 'unranked', label: 'Unranked' },
];

// Uses the same board-grid CenterBoard renders for Draft — building a
// personal big board is structurally the same problem as building the
// consensus one. Every player is clickable/undimmed here regardless of
// live-draft .drafted status (alwaysClickable/hideDraftedStyle on
// CenterBoard/PlayerCard) — scouting happens independent of who's already
// off the board in the real draft.
//
// Scouting BUILDS boards, it doesn't compare one personal opinion against a
// fixed consensus — so evaluations are kept per board (Consensus/Dan/Ryan,
// same three identities the Draft/UDFA board-switcher uses), all loaded at
// once here so the info card's ‹/› arrows can page between an analyst's
// takes on the same player without losing the current selection. "My
// Board" (ScoutingLeftPanel) always reflects the currently active board's
// in-progress personal order.
const isAdmin = () => isAdminEmail(getCurrentUser()?.email);

export default function ScoutingView({ players }) {
    // Which boards exist comes from the registry and is only known once it has
    // loaded, which happens alongside the pools.
    const [everyBoard, rereadBoards] = useBoardList();
    // Filtered as it is drawn: who is asking changes when somebody signs in.
    const boardList = everyBoard.filter(mayViewBoard);
    // Board and selected player live in the URL: "here's what Dan says about
    // this guy" is the thing you actually want to send someone.
    // The URL carries the board's slug, not its id: a link should survive an
    // analyst being renamed, and an opaque id in an address bar helps nobody.
    const [boardSlug, setBoardSlug] = useUrlParam('board', 'consensus');
    const activeBoard = (boardBySlug(boardSlug) ?? boardList[0])?.id ?? null;
    const setActiveBoard = (id) => setBoardSlug(boardById(id)?.slug ?? '');
    // Each analyst's own rankings file — switching board switches the actual
    // player pool, not just the overlay on top of one shared list.
    // Scouting is the one view that genuinely needs every board at once:
    // the info card pages between analysts' takes on the same player, and
    // switching boards must not wait on a fetch. Everywhere else pays for
    // the active board alone — see boardsToOpen.
    const { pools } = useBoardRankings(players, { allBoards: true });
    const boardPlayers = pools?.[activeBoard] ?? players;
    const [boards, setBoards] = useBoardStates(pools, activeBoard, rereadBoards);
    // The address holds his name, or his id where somebody else has the name.
    const [selectedParam, setSelectedParam] = useUrlParam('player', '');
    // replace, not push: flicking between players shouldn't fill the history
    // stack, but the address bar should still point at whoever is open.
    const [tagFilter, setTagFilter] = useState('all');
    const [addOpen, setAddOpen] = useState(false);
    const [settingsOpen, setSettingsOpen] = useState(false);
    // The board asked about before it is deleted.
    const [doomed, setDoomed] = useState(null);
    const [resetting, setResetting] = useState(false);

    const handleDeleteBoard = async () => {
        const { id } = doomed;
        setDoomed(null);
        try {
            await deleteBoard(id);
        } catch (err) {
            setToast({ message: err.message, tone: 'error' });
            return;
        }
        // Forgotten by the list and the pools, as a new one is; another board is shown.
        invalidateBoards();
        rereadBoards();
        setBoardSlug('');
    };

    // Open while set: what to start from, and the experts to choose an author from.
    const [newBoard, setNewBoard] = useState(null);
    // Rows an import named that no board knows. They are PROPOSED, never
    // written: they go to Add Players, which is the one path that checks a new
    // name against everybody already known before minting a record.
    const [pendingImport, setPendingImport] = useState(null);
    // A board waiting for the review of the file it starts from.
    const [pendingBoard, setPendingBoard] = useState(null);
    // What the open review has made so far: what it asked for -> the new player's id.
    const created = useRef(new Map());
    const [renaming, setRenaming] = useState(null);
    const [toast, setToast] = useState(null);
    const dismissToast = useCallback(() => setToast(null), []);
    // Removing a rankings-file player only HIDES him — the file still has him —
    // so there has to be a way back. Undo doesn't cover base data: it is shared
    // by every board, and rewinding one board's history must not silently
    // resurrect a player another analyst removed.
    const [hidden, setHidden] = useState(() => hiddenPlayers());
    // On mobile the three columns stack, so the info card would sit far below
    // the board — tapping a player looked like it did nothing. Present it as
    // a modal there instead. Still fully editable: this is Scouting.
    const { showRanking, showSidePanel } = useScoutingLayout();
    // Who holds the shared board decides what may be edited.
    useStoreChanges([MAINTAINERS]);
    const readOnly = !canEdit({
        kind: 'placement', ownerId: boardById(activeBoard)?.ownerId, shared: !boardById(activeBoard)?.authorId,
        madeHere: boardById(activeBoard)?.madeHere,
    });
    // How the middle column is grouped. A view preference, not board data —
    // it changes how the same players are read, never where they sit.
    const [groupBy, setGroupBy] = useState('position');

    // The invite list, so the Claim control knows whether a board's owner
    // still has access. One collection read for a signed-in expert, cached
    // from then on — and nothing but a button depends on it, so a viewer
    // (whose read the rules refuse) and an offline session both degrade to
    // "no reason to think anybody is revoked", which hides the control
    // rather than offering one that would fail. See ownerRevokedLocally.
    const [, setInvitesLoaded] = useState(0);
    useEffect(() => {
        if (!isExpert()) return undefined;
        const stops = [followInvites, followAdmins].map(follow => follow(() => setInvitesLoaded(n => n + 1)));
        return () => stops.forEach(stop => stop());
    }, [activeBoard]);

    // Whether the Claim control should be offered at all. Answered from the
    // cache above; the rules re-ask against live data when the claim is
    // actually attempted, and they are the ones that decide.
    const claimable = boardClaimableBy(boardById(activeBoard), getCurrentUser()?.id ?? null, { admin: isAdmin() });

    const state = boards[activeBoard] ?? { version: 1, entries: [] };

    const entryById = useMemo(
        () => new Map(state.entries.filter(e => e.playerId).map(e => [e.playerId, e])),
        [state.entries],
    );
    const entryFor = (name, qualifier) => entryById.get(qualifier?.id) ?? null;

    // Scouting's "Total Rank", "Position Rank" and "Round.Group" are not a
    // parallel set of fields — they ARE the board's own parameters, the ones
    // CenterBoard places cards by and the exported rankings CSV carries into
    // the draft board and roster import.
    //
    // Only the group and the within-tier order are stored. Total rank and
    // position rank are DERIVED from them (see boardRanking.js): subgroups
    // are authoritative, so 1.2 always outranks 1.3, and within a tier the
    // order is the analyst's explicit choice or, failing that, positional
    // value. That's why they can't drift apart or collide — there is one
    // ordering and both numbers are read off it.
    const effectivePlayers = useMemo(
        () => rankBoard(boardPlayers, entryFor),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [boardPlayers, entryById],
    );

    const selectedPlayer = selectedParam
        ? effectivePlayers.find(p => p.id === selectedParam) ?? effectivePlayers.find(p => p.name === selectedParam) ?? null
        : null;
    const selectedKey = playerKey(selectedPlayer);
    const selectedId = selectedPlayer?.id ?? null;
    /** Takes a player, a name from a link, or nothing to close the card. */
    const select = (who) => {
        const shared = who?.id && effectivePlayers.some(p => p.id !== who.id && p.name === who.name);
        const ref = typeof who === 'string' ? who : who ? (shared ? who.id : who.name) : '';
        setSelectedParam(ref, { replace: true });
    };
    const toggleSelected = p => select(playerKey(p) === selectedKey ? null : p);

    // Remarks belong to whoever wrote them, not to the board — so they survive
    // the board freezing, and one man's view of a player runs across every
    // season he watches him. See utils/evaluations.js.
    const seasons = listSeasons();
    // Mine, not the board's. What is shown here while building a board is
    // what THIS analyst has written; everybody else's is on the player card,
    // grouped by author, which is what SPEC.md asks for.
    const ownerId = myVoice();
    const selectedRemarksChanged = useStoreChanges(remarkPaths(selectedId));
    // A player's remarks are loaded when somebody asks for him; their arrival,
    // and every change to them, draws the card again.
    useEffect(() => {
        if (selectedId) openEvaluations([selectedId]);
    }, [selectedId]);

    const selectedRemarks = useMemo(
        () => (ownerId && selectedId ? remarksFor(ownerId, selectedId) : []),
        // The count stands for what is in the store.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [ownerId, selectedId, selectedRemarksChanged],
    );

    const handleAddRemark = (kind, text) => {
        if (!ownerId || !selectedId) return;
        // Stamped with the CURRENT season, not the board's: a note written
        // today is a note from today, even while an old board is on screen.
        addRemark(ownerId, selectedId, kind, text, currentSeason()?.id ?? null);
    };

    const handleRemoveRemark = (remarkId) => {
        if (ownerId && selectedId) removeRemark(ownerId, selectedId, remarkId);
    };

    const visiblePlayers = useMemo(() => {
        return effectivePlayers.filter(p => {
            // Unranked means nobody has placed him in a tier yet — the state
            // every added player starts in, and the working list an analyst
            // needs after a weekend of games.
            if (tagFilter === 'unranked') return p.round == null;
            if (tagFilter === 'all') return true;
            const entry = entryFor(p.name, p);
            if (tagFilter === 'untagged') return !entry?.tag;
            return entry?.tag === tagFilter;
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [effectivePlayers, tagFilter, entryById]);

    // History is per board — undoing on Dan's board must not rewind Ryan's.
    // Bounded, since a scouting board's entries can run to the full pool.
    const past = useRef({});
    // Depth is tracked per board, not as one number: the Undo button reflects
    // whichever board is on screen, and switching to an untouched board must
    // show nothing to undo rather than the previous board's depth.
    const [undoDepths, setUndoDepths] = useState({});
    const canUndo = (undoDepths[activeBoard] ?? 0) > 0;

    const recordDepth = (board) => {
        setUndoDepths(prev => ({ ...prev, [board]: past.current[board]?.length ?? 0 }));
    };

    const commitBoard = (entries) => {
        // Spread the current state rather than rebuilding it: dropping the
        // `seeded` flag here un-seeded the board on every edit, so the next
        // load re-seeded it from the file and threw the edit away.
        const next = { ...boards[activeBoard], version: 1, entries };
        const stack = past.current[activeBoard] ?? (past.current[activeBoard] = []);
        stack.push(boards[activeBoard]);
        if (stack.length > 25) stack.shift();
        recordDepth(activeBoard);

        scoutingState.saveState(activeBoard, next);
        setBoards(prev => ({ ...prev, [activeBoard]: next }));
    };

    const undoBoard = () => {
        const stack = past.current[activeBoard];
        const previous = stack?.pop();
        if (!previous) return;
        recordDepth(activeBoard);
        scoutingState.saveState(activeBoard, previous);
        setBoards(prev => ({ ...prev, [activeBoard]: previous }));
    };

    const saveEntry = (updated) => {
        if (updated.playerId) commitBoard(applyEntry(boards[activeBoard].entries, updated, effectivePlayers));
    };

    const handleReorder = (newOrder) => {
        const entries = reorder(boards[activeBoard].entries, effectivePlayers, newOrder);
        if (entries) commitBoard(entries);
    };

    // Adding prospects. Base data (name/position/school) is shared by every
    // board — that a player exists is a fact — while the tier, tag, remarks
    // and matrix numbers entered alongside it are this analyst's opinion and
    // land on the active board only. The athletic matrix is the exception:
    // it measures the player, so it is global like the base data.
    //
    // Ranks are applied last, as moves against the ordering the earlier rows
    // produced, so a batch that ranks several players lands as one undo step
    // rather than one per player.
    const handleAddProspects = async (rows) => {
        // Each row says who it is: a known player joins this season, anybody else is new.
        const known = rows.filter(r => r.playerId);
        // Asked before anything is written: stored remarks must not be replaced by these.
        const unread = 'Your remarks could not be read, so the ones here were not stored. Try again when online.';
        if (!await openEvaluations(saidAbout(known.map(r => ({ ...r, id: r.playerId }))))) throw new Error(unread);
        restorePlayers(known.map(r => r.playerId));
        setHidden(hiddenPlayers());
        playerRegistry.fillBlanksMany(known.map(r => ({ id: r.playerId, position: r.position, school: r.school })));
        // A review sent again after a failure must not make its new players again.
        const ids = rows.map((r) => {
            if (r.playerId) return r.playerId;
            const asked = `${r.key}|${r.name}|${r.position}|${r.school}`;
            if (!created.current.has(asked)) created.current.set(asked, addProspect({ name: r.name, position: r.position, school: r.school }));
            return created.current.get(asked);
        });

        // The measurements are his, not the board's: one write for all of them.
        playerRegistry.setFactsMany(rows.map((r, i) => ({
            id: ids[i],
            patch: {
                ...(r.matrixTotal !== '' ? { athleticMatrixTotal: r.matrixTotal } : {}),
                ...(r.matrixPosition !== '' ? { athleticMatrixPosition: r.matrixPosition } : {}),
            },
        })));

        // The new players have to be in the pool before they can be ranked
        // within it, so the merged pool is rebuilt here rather than waiting
        // for the hook's own reload.
        // A board being made from a file has nobody placed yet.
        const held = pendingBoard ? boardPlayers.map(p => ({ ...p, round: null, tier: null })) : boardPlayers;
        const pool = [...held, ...rows
            .map((r, i) => ({ row: r, id: ids[i] }))
            .filter(({ id }) => !held.some(p => p.id === id))
            .map(({ row, id }) => ({ ...toPoolPlayer(row), id }))];
        const entries = addPlayers(pendingBoard ? [] : boards[activeBoard].entries, rows.map((r, i) => ({ ...r, id: ids[i] })), pool);

        invalidatePools();
        if (pendingBoard) await makeBoard({ ...pendingBoard, entries });
        // On a board that may not be changed the players only join the season.
        else if (!readOnly) commitBoard(entries);
        // Remarks are about the player, so they count wherever the rows went.
        if (!await addRemarks(myVoice(), rows.map((r, i) => ({ ...r, id: ids[i] })), currentSeason()?.id ?? null)) {
            setToast({ message: unread, tone: 'error' });
        }
    };

    // Correcting a player's base data. Name, position and school together are
    // the identity, so changing any of them is a migration: the board entries
    // and matrix scores are keyed by that identity and have to follow, or they
    // are orphaned on a player who no longer exists. Returns a message when the
    // change can't be made.
    const handlePlayerSave = ({ previous, name, position, school }) => {
        const changed = name !== previous.name || position !== previous.position
            || school !== (previous.school ?? '');
        if (!changed) return null;

        // Position stays with the board, so his record's own decides.
        const twin = twinOf(previous.id, { name, school });
        if (twin) return `Another ${twin.name} with that position, school and draft year already exists.`;

        // Name and school are FACTS: he has one name and went to one school,
        // and getting either wrong is a mistake to correct everywhere.
        //
        // Position is an OPINION. "I see him as an EDGE" is exactly the thing
        // analysts disagree about, and they already do — Rueben Bain Jr. sits
        // at DL.3T on consensus and EDGE elsewhere, because the boards were
        // seeded from different files. There was simply no way to SET one
        // without setting everybody's. So it is set globally when a player is
        // first added, and after that each board keeps its own.
        // The record keeps its id and gains the old identity as an alias.
        if (previous.id) playerRegistry.rename(previous.id, { name, school });

        setBoards(renameOnBoards(boardList.map(b => b.id), activeBoard, previous.id, { name, position, school }));
        invalidatePools();
        if (name !== previous.name) select({ id: previous.id, name });
        return null;
    };

    const handlePlayerDelete = (player) => {
        deletePlayer(player);
        setHidden(hiddenPlayers());
        invalidatePools();
        select(null);
    };

    const handleRestoreAll = () => {
        restorePlayers(hidden);
        setHidden(hiddenPlayers());
        invalidatePools();
    };

    const cycleBoard = (dir) => {
        const ids = boardList.map(b => b.id);
        const idx = ids.indexOf(activeBoard);
        if (idx === -1) return;
        setActiveBoard(ids[(idx + dir + ids.length) % ids.length]);
    };

    /** Makes the board and shows it. */
    const makeBoard = async (fields) => {
        const board = await createBoard(fields);
        // Thrown rather than returned: the window keeps itself open and says why.
        // createBoard answers null for an empty name, which the window blocks, and
        // for a database without a season.
        if (!board) {
            throw new Error(
                'The board was not created, because this season could not be found. '
                + 'The database has no current season — it has to be seeded before '
                + 'boards can be made.',
            );
        }
        // The pools are keyed by board AND the board list itself is read once,
        // so a new board needs both forgotten before it can be shown as itself
        // rather than as whatever the default pool holds.
        invalidateBoards();
        rereadBoards();
        setActiveBoard(board.id);
    };

    /** A file's rows are reviewed first; the board is made when they are submitted. */
    const handleCreateBoard = async ({ file, ...fields }) => {
        // An expert with an invite but no author record can still create boards,
        // and one held by a uid without a record can never be claimed back:
        // ownerRevoked() finds no author and fails closed. So the record first.
        // Imported here, so that a local build never pulls the Firebase SDK in.
        if (isExpert() && fields.authorId === getCurrentUser()?.id) {
            const { ensureAuthorRecordNow } = await import('../utils/auth');
            if (!await ensureAuthorRecordNow()) {
                throw new Error(
                    'Could not set up your author record just now, so the board was not created. '
                    + 'A board created without one cannot be claimed, released or recovered afterwards. '
                    + 'Check your connection and try again.',
                );
            }
        }
        if (!file) return makeBoard(fields);

        const rows = rowsFromBoardFile(await readCsvFile(file));
        if (!rows.length) throw new Error('No players found in that file. It needs a name column.');
        await ensureAllPlayers();
        setPendingBoard(fields);
        setPendingImport(rows);
        setAddOpen(true);
        return undefined;
    };

    // Experts choose the author among those who have signed in, themselves first in mind.
    const openNewBoard = (from) => {
        setNewBoard({ from, experts: null });
        if (!isExpert()) return;
        const me = getCurrentUser()?.id;
        openPeople().catch(() => {}).then(() => {
            const known = signedInExperts();
            const experts = known.some(a => a.id === me) ? known : [{ id: me, name: 'Me' }, ...known];
            setNewBoard(open => (open ? { ...open, experts } : open));
        });
    };

    /**
     * Claim/orphan — the board/author ownership model from BUGS.md. Both
     * take the caller's own uid explicitly (getCurrentUser()?.id) rather
     * than boardRegistry reading auth.js itself: boardRegistry is imported
     * by permissions.js, which auth.js also feeds, and closing that into a
     * cycle isn't worth it for one id. boardById/authorOf read the live
     * repository directly, not boardList — rereadBoards() below only forces
     * the re-render.
     */
    const handleClaimBoard = async () => {
        const result = await claimBoard(activeBoard, getCurrentUser()?.id ?? null, { admin: isAdmin() });
        if (!result.ok) return;
        rereadBoards();
    };

    const handleOrphanBoard = async () => {
        const result = await orphanBoard(activeBoard, getCurrentUser()?.id ?? null);
        if (!result.ok) return;
        rereadBoards();
    };

    const handleExportSpreadsheet = async () => {
        // Remarks are loaded per player, and only the cards looked at have been:
        // on a shared build one read for each player on the board.
        // Not `isExpert`: an expert whose access is unconfirmed has stored ones.
        if (!await remarksRead(ownerId, getCurrentUser(), effectivePlayers.map(p => p.id))) {
            setToast({ message: 'Your remarks could not be read, so nothing was exported. Try again when online.', tone: 'error' });
            return;
        }
        const csv = exportBoardCSV(effectivePlayers, {
            entryFor: (p) => entryFor(p.name, p),
            // Mine. Remarks belong to a person, so a board export carries the
            // exporter's own — not "the board's", which was never a thing that
            // could be read back consistently.
            remarksFor: (p) => (ownerId && p.id ? remarksFor(ownerId, p.id) : []),
            matrixFor: (p) => athleticMatrix.getScores(p.id),
        });
        downloadText(`rankings_${boardById(activeBoard)?.slug ?? activeBoard}.csv`, csv);
    };

    return (
        <div className="roster-view">
            <Toast message={toast?.message} tone={toast?.tone} onDismiss={dismissToast} />
            {/* Until they arrive everybody looks unplaced, which reads as an
                empty board. A line, not a screen: a load that fails must not
                take the view with it. */}
            {!pools && <div className="boards-loading" role="status">Loading the boards…</div>}
            <div className="top-panel">
                <div className="roster-brand">
                    <span className="roster-brand-name">SCOUTING</span>
                    <span className="roster-brand-sub">BUILD YOUR BOARD</span>
                </div>

                <div style={{ width: '20px' }} />

                <BoardSwitcher
                    boards={boardList}
                    activeId={activeBoard}
                    onSelect={(b) => setActiveBoard(b.id)}
                />

                {boardById(activeBoard) && !boardById(activeBoard).authorId && (
                    <MaintainerControl seasonId={boardById(activeBoard).seasonId} role="consensus"
                        label="shared board" />
                )}

                {/* Only the actual owner — matches what firestore.rules
                    itself would accept for a write to this field. */}
                {isExpert() && boardById(activeBoard)?.authorId
                    && boardById(activeBoard)?.ownerId === getCurrentUser()?.id && (
                    <label className="board-switcher">
                        <span className="switcher-label">VISIBLE TO</span>
                        <select className="header-select visibility-select" aria-label="Who can see this board"
                            value={boardById(activeBoard)?.visibility ?? 'expert'}
                            onChange={(e) => {
                                setBoardVisibility(activeBoard, e.target.value);
                                rereadBoards();
                            }}>
                            <option value="expert">Experts only</option>
                            <option value="private">Just you</option>
                            <option value="public">Everyone</option>
                        </select>
                    </label>
                )}

                <div className="roster-zoom-ctrl" style={{ gap: 6 }}>
                    {TAG_FILTERS.map(f => (
                        <button
                            key={f.id}
                            onClick={() => setTagFilter(f.id)}
                            className={`rv-ctrl-btn ${tagFilter === f.id ? 'active' : ''}`}
                            style={{ width: 'auto', padding: '2px 8px' }}
                        >{f.label}</button>
                    ))}
                </div>

                <label className="board-switcher">
                    <span className="switcher-label">GROUP BY</span>
                    <select className="header-select" aria-label="Group by" value={groupBy}
                        onChange={e => setGroupBy(e.target.value)}>
                        {GROUPINGS.map(g => <option key={g.id} value={g.id}>{g.label}</option>)}
                    </select>
                </label>

                <div style={{ flex: 1 }} />

                <div className="top-actions">
                    <button
                        onClick={() => setAddOpen(true)}
                        className="action-pill add-pill"
                        title="Add prospects missing from the rankings"
                    >+ Add Players</button>
                    <button
                        onClick={undoBoard}
                        disabled={!canUndo}
                        className="action-pill undo-pill"
                        title="Undo the last change on this board"
                    >Undo</button>
                    <Menu items={[
                        // Only a personal board has an owner. Claim is offered when it is up
                        // for grabs, from the cached invites; the rules decide.
                        isExpert() && boardById(activeBoard)?.authorId && (
                            boardById(activeBoard)?.ownerId === getCurrentUser()?.id
                                ? { label: 'Release Ownership', onClick: handleOrphanBoard, title: 'Any expert can claim it again afterward' }
                                : claimable && { label: 'Claim This Board', onClick: handleClaimBoard, title: boardById(activeBoard)?.ownerId
                                    ? 'The expert who held this board no longer has access' : 'Nobody owns this board yet' }
                        ),
                        !readOnly && (isExpert() || boardById(activeBoard)?.madeHere) && boardById(activeBoard)
                            && { label: 'Rename Board…', onClick: () => setRenaming(activeBoard) },
                        { label: 'Export Board CSV…', onClick: handleExportSpreadsheet, title: 'The whole board, editable in Sheets and importable again' },
                        // Into the season worked in only: an older board's places are that year's.
                        ...(viewedSeason()?.id === currentSeason()?.id ? [
                            { label: 'New Board…', onClick: () => openNewBoard(''), title: 'Empty, from a CSV file or from another board' },
                            boardById(activeBoard) && { label: 'Copy this board…', onClick: () => openNewBoard(activeBoard), title: 'A board of your own that starts as this one' },
                            isOwnBoard(boardById(activeBoard)) && { label: 'Delete this board…', tone: 'danger', onClick: () => setDoomed(boardById(activeBoard)) },
                        ] : []),
                        viewedSeason()?.id === currentSeason()?.id && boardList.some(isOwnBoard)
                            && { label: 'Reset Scouting…', tone: 'danger', onClick: () => setResetting(true) },
                        { label: 'Settings…', onClick: () => setSettingsOpen(true), title: 'Positional value and the Athletic Matrix link — shared by every board' },
                        ...(hidden.length ? [{
                            label: `Restore ${hidden.length} Removed Player${hidden.length === 1 ? '' : 's'}`,
                            onClick: handleRestoreAll,
                            title: 'Bring back players removed from every board',
                        }] : []),
                    ]} />
                </div>
            </div>

            <div className="scouting-layout">
                {showRanking && (
                <ScoutingLeftPanel
                    orderedPlayers={effectivePlayers}
                    selectedKey={selectedKey}
                    // Clicking the selected player again closes his card — the same
                    // gesture that opened it, which is how a toggle should behave.
                    onSelect={toggleSelected}
                    onReorder={readOnly ? null : handleReorder}
                />
                )}

                <ScoutingGroupedList
                    players={visiblePlayers}
                    groupBy={groupBy}
                    selectedKey={selectedKey}
                    // Clicking the selected player again closes his card — the same
                    // gesture that opened it, which is how a toggle should behave.
                    onSelect={toggleSelected}
                    tagFor={(name, qualifier) => entryFor(name, qualifier)?.tag ?? null}
                    // On a phone this is the only column, so the players the
                    // grouping cannot place go at the bottom of it.
                    unmatchedInline={!showSidePanel}
                />

                {showSidePanel && (
                    <UnmatchedList
                        players={visiblePlayers}
                        groupBy={groupBy}
                        selectedKey={selectedKey}
                        onSelect={toggleSelected}
                        tagFor={(name, qualifier) => entryFor(name, qualifier)?.tag ?? null}
                    />
                )}

                {/* Only when somebody is selected. The panel floats over the
                    unmatched column, so rendering its "select a player"
                    placeholder would hide that column permanently — which is
                    the column you are looking at when nobody is selected. */}
                {showSidePanel && selectedPlayer && (
                    <ScoutingControls
                        key={`${selectedKey ?? 'none'}-${activeBoard}`}
                        player={selectedPlayer}
                        entry={selectedPlayer ? entryFor(selectedPlayer.name, selectedPlayer) : null}
                        onChange={saveEntry}
                        readOnly={readOnly}
                        onClose={() => select(null)}
                        boardLabel={selectedPlayer ? boardById(activeBoard)?.label ?? '' : null}
                        onPrevBoard={() => cycleBoard(-1)}
                        onNextBoard={() => cycleBoard(1)}
                        remarks={selectedRemarks}
                        seasons={seasons}
                        onAddRemark={handleAddRemark}
                        remarksOpen={!isExpert()}
                        onRemoveRemark={handleRemoveRemark}
                        onPlayerSave={handlePlayerSave}
                        onPlayerDelete={handlePlayerDelete}
                    />
                )}
            </div>

            {renaming && (
                <TextPromptDialog
                    title="Rename board"
                    submitLabel="Rename"
                    initialValue={boardById(renaming)?.label ?? ''}
                    onCancel={() => setRenaming(null)}
                    onSubmit={(label) => {
                        renameBoard(renaming, label);
                        rereadBoards();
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

            {newBoard && (!isExpert() || newBoard.experts) && (
                <CreateBoardModal
                    isOpen
                    onClose={() => setNewBoard(null)}
                    onCreate={handleCreateBoard}
                    boards={boardList}
                    experts={newBoard.experts}
                    me={getCurrentUser()?.id ?? null}
                    from={newBoard.from}
                />
            )}

            {settingsOpen && (
                <SettingsModal
                    isOpen
                    onClose={() => setSettingsOpen(false)}
                    // Positional value orders players nobody has placed, so a
                    // change has to re-rank the boards, not just the next one
                    // somebody opens.
                    onChanged={invalidatePools}
                />
            )}

            {addOpen && (
                <AddProspectsModal
                    isOpen
                    onClose={() => { setAddOpen(false); setPendingImport(null); setPendingBoard(null); created.current.clear(); }}
                    onSubmit={handleAddProspects}
                    initialRows={pendingImport}
                    boardLocked={!pendingBoard && readOnly}
                />
            )}

            {!showSidePanel && selectedPlayer && (
                <ScoutingControls
                    key={`${selectedKey}-${activeBoard}-modal`}
                    variant="modal"
                    player={selectedPlayer}
                    entry={entryFor(selectedPlayer.name, selectedPlayer)}
                    onChange={saveEntry}
                    readOnly={readOnly}
                    onClose={() => select(null)}
                    boardLabel={boardById(activeBoard)?.label ?? ''}
                    onPrevBoard={() => cycleBoard(-1)}
                    onNextBoard={() => cycleBoard(1)}
                    remarks={selectedRemarks}
                    seasons={seasons}
                    onAddRemark={handleAddRemark}
                    remarksOpen={!isExpert()}
                    onRemoveRemark={handleRemoveRemark}
                    onPlayerSave={handlePlayerSave}
                    onPlayerDelete={handlePlayerDelete}
                />
            )}
        </div>
    );
}
