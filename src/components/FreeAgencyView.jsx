import { ensureAllPlayers } from '../utils/seasonPlayers';
import MaintainerControl from './MaintainerControl';
import { mayPublish } from '../utils/roles';
import React, { useState, useCallback, useEffect } from 'react';
import useIsMobile from '../hooks/useIsMobile';
import useUrlParam from '../hooks/useUrlParam';
import * as faState from '../utils/faState';
import { viewedSeason } from '../utils/seasons';
import { openMyCharts } from '../utils/openCharts';
import * as rosterState from '../utils/rosterState';
import { formatRosterList, parseRosterList, ROSTER_COLUMNS } from '../utils/rosterList';
import { applyRosterRows, reviewRosterRows, rosterNote, recordSigning } from '../utils/rosterImport';
import ImportModal from './ImportModal';
import { getSessionTeam } from '../utils/appSettings';
import { SPECIALIST_IDS } from '../utils/rosterState';
import { formRows } from '../utils/rosterState';
import { movePlayer, moveRow, setSpots, addRow, addRowsOf, placeCandidate, cutNotice } from '../utils/chartEdits';
import DepthChartGrid from './DepthChartGrid';
import Toast from './Toast';
import ChartSelector from './ChartSelector';
import ViewedChart from './ViewedChart';
import { TextPromptDialog } from './Dialogs';
import Menu from './Menu';
import OfficialBar from './OfficialBar';
import { voiceName } from '../utils/people';
import { AUTHOR_NAMES } from '../utils/records';
import { canEdit } from '../utils/permissions';
import { canPublish } from '../utils/officialVersion';
import useUndoableState from '../hooks/useUndoableState';
import UnrankedModal from './UnrankedModal';
import ResetDialog from './ResetDialog';
import { downloadText } from '../utils/download';
import { readCsvFile } from '../utils/csvFile';
import useStoreChanges from '../hooks/useStoreChanges';
import { MAINTAINERS } from '../utils/roles';

// Needs + candidates snapshot — not a signing tracker (see faState.js).
// Renders the same DepthChartGrid Roster uses, against FA's own candidate
// pool. Roster's real depth chart is read fresh on every render (cheap,
// always current) purely to compute need indicators — never written to.
function OwnChart({ masterPlayers, draftedPlayers, onInfoOpen, selector }) {
    const [isAddOpen, setIsAddOpen] = useState(false);
    const [pendingImport, setPendingImport] = useState(null);
    const [resetting, setResetting] = useState(false);
    const [addPositionPhase, setAddPositionPhase] = useState(null);
    // Same control Roster has: this grid is desktop-wide by design, so on a
    // phone it needs shrinking to be navigable. FA renders the identical
    // DepthChartGrid but was missing it.
    const isMobile = useIsMobile();
    const [, setHelp] = useUrlParam('help', '');
    const [zoomLevel, setZoomLevel] = useState(1);

    // The official bar and the publish button read the store while drawing, and
    // publishing follows whoever maintains the chart.
    useStoreChanges([MAINTAINERS, AUTHOR_NAMES, ...faState.paths()]);
    const [officialNote, setOfficialNote] = useState(null);
    const [toast, setToast] = useState(null);
    const dismissToast = useCallback(() => setToast(null), []);

    const [state, setState, history] = useUndoableState(
        () => faState.loadState(),
        useCallback(next => faState.saveState(next), []),
    );

    // Another device's write to this season's candidate board. adoptRemote
    // (not setState/reset) — see rosterState.js's identical effect and
    // useUndoableState's adoptRemote for why: this must neither echo the
    // value back to storage nor land on the undo stack as something this
    // browser's own Undo could revert.
    // `history` is a new object on every render; depending on it resubscribed forever.
    const { adoptRemote } = history;
    const followed = faState.followPath();
    useEffect(() => {
        return faState.followState(() => {
            adoptRemote(faState.loadState());
        });
    }, [followed, adoptRemote]);

    // Free agency opens on last season's roster rather than an empty grid —
    // that's the squad you actually carry into it, and the thing needs are
    // judged against. Only when nothing has been saved yet, so it can never
    // overwrite work; a failure leaves the empty grid rather than blocking.
    const [seeding, setSeeding] = useState(() => !faState.hasSavedState());
    useEffect(() => {
        if (!seeding) return;
        let cancelled = false;
        (async () => {
            // The chart may arrive long after this page is drawn, and who is
            // looking later still; nothing else says that the official one is in.
            await openMyCharts();
            if (!cancelled) {
                // Already stored, so shown and not saved.
                if (faState.hasSavedState()) history.adoptRemote(faState.loadState());
                setSeeding(false);
            }
        })();
        return () => { cancelled = true; };
        // history.reset is stable; the object identity is not.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [seeding]);

    // FA's own board — the roster as it stands going into the draft — not
    // Roster's, which is where the draft has already been run.
    const needs = faState.computePositionNeed(state);
    const openNeeds = Object.entries(needs).filter(([, n]) => n.stillNeed > 0);

    const performMove = useCallback((src, dst) => {
        if (src.posId === dst.posId && src.slotIdx === dst.slotIdx) return;
        setState(prev => movePlayer(prev, src, dst));
    }, [setState]);

    const performRowMove = useCallback((srcIdx, srcPhase, dstIdx, dstPhase) => {
        if (isNaN(srcIdx)) return;
        setState(prev => moveRow(prev, srcIdx, srcPhase, dstIdx, dstPhase));
    }, [setState]);

    const handleDeletePosition = (phase, posId) => {
        // Whoever stood in the row goes to the cut panel, as on the roster.
        setState(prev => rosterState.deletePositionRow(prev, phase, posId));
    };

    const handleSlotsChange = (id, val) => setState(prev => setSpots(prev, id, val));

    const handleAddPosition = (label) => {
        setState(prev => addRow(prev, addPositionPhase, label));
        setAddPositionPhase(null);
    };

    // Additive only: adds any Roster position row FA doesn't already have
    // (matched by label), never touches rows FA already has candidates in.
    const handleSyncPositionsFromRoster = () => {
        const snap = rosterState.loadState();
        if (snap) setState(prev => addRowsOf(prev, snap));
    };

    const handleAddCandidate = ({ id: linkedId, name, position, rosterRow, team, previousTeam, draftYear, draftRound }) => {
        // Where a candidate plays now is a fact about him, not about this
        // shortlist, so it goes on his record the same way a signing's does.
        // Resolved for EVERY candidate, not only one who arrives with facts.
        // This sat inside the branch below, so a candidate typed in as a bare
        // name was placed on the shortlist with no registry record at all —
        // and since the save-time stamp resolves with create:false, he never
        // acquired one. A player is registered before he is placed; this is
        // the path where that was not true.
        //
        // The form says who: the player picked from its list, or a new one.
        const candidateId = linkedId;

        if (team || previousTeam || draftYear || draftRound) {
            const id = candidateId;
            if (id) recordSigning(id, { team, previousTeam, draftYear, draftRound });
        }

        // The row the form asked for outright, rather than inferred from what
        // he plays — see UnrankedModal. No row for him: the cut panel.
        const candidate = { name, position, rosterRow, playerId: candidateId ?? null };
        const placed = placeCandidate(state, candidate);
        setState(prev => placeCandidate(prev, candidate).state);
        const why = cutNotice(placed, name, position);
        if (why) setToast({ message: why, tone: 'info' });
    };

    const handleExport = () => {
        const csv = formatRosterList(state);
        downloadText('fa_candidates.csv', csv);
    };
    const downloadTemplate = () => {
        downloadText('fa_candidates_template.csv', `${ROSTER_COLUMNS.join(',')}\n`);
    };


    // An import is a proposal: every row is reviewed before anything is stored.
    const handleImport = async (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        const rows = parseRosterList(await readCsvFile(file));
        if (!rows.length) {
            setOfficialNote('No players found in that file. It needs a name column.');
            return;
        }
        await ensureAllPlayers();
        setPendingImport(rows);
    };

    const applyImport = (reviewed) => {
        // reset, not setState: undoing back into the file you just replaced
        // would be surprising rather than useful. No club: these are candidates.
        history.reset(applyRosterRows(reviewed, state.positionConfig));
        setPendingImport(null);
    };

    // What the save refuses is not offered. Asked at each drawing: who is here can arrive late.
    const locked = !canEdit({ kind: 'stage' });

    return (
        <div className="roster-view">
            <div className="top-panel">
                <div className="roster-brand">
                    <span className="roster-brand-name">FREE AGENCY</span>
                    <span className="roster-brand-sub">NEEDS &amp; CANDIDATES</span>
                </div>

                <div style={{ width: '20px' }} />

                {selector}

                <div style={{ flex: 1 }} />

                {/* Always rendered. A view named "needs" that shows nothing
                    when there are none is indistinguishable from one where
                    the feature is broken — which is exactly how it read. */}
                <div className="fa-needs" title="Positions where the roster is short of its own slot count">
                    <span className="fa-needs-label">NEEDS</span>
                    {openNeeds.length > 0
                        ? openNeeds.map(([label, n]) => (
                            <span key={label} className="rv-ctrl-btn fa-need" style={{ width: 'auto', padding: '2px 8px', cursor: 'default' }}>
                                {label} ({n.stillNeed})
                            </span>
                        ))
                        : <span className="fa-needs-none">roster is full at every position</span>}
                </div>

                <div style={{ flex: 1 }} />

                {/* Zoom is a small-screen affordance: the depth chart is
                    desktop-wide by design, so on a phone it needs shrinking to
                    be navigable. On a desktop there is nothing to solve, and a
                    permanent "100%" beside the real controls is just noise. */}
                {isMobile && (
                    <div className="roster-zoom-ctrl">
                        <button
                            onClick={() => setZoomLevel(z => Math.max(0.5, +(z - 0.1).toFixed(2)))}
                            className="rv-ctrl-btn"
                            title="Zoom out"
                        >−</button>
                        <span className="rv-zoom-label">{Math.round(zoomLevel * 100)}%</span>
                        <button
                            onClick={() => setZoomLevel(z => Math.min(1, +(z + 0.1).toFixed(2)))}
                            className="rv-ctrl-btn"
                            title="Zoom in"
                        >+</button>
                    </div>
                )}

                <div className="top-actions">
                    {!locked && (
                        <>
                            <button onClick={() => setIsAddOpen(true)} className="action-pill">+ Add Candidate</button>
                            <button
                                onClick={history.undo}
                                disabled={!history.canUndo}
                                className="action-pill undo-pill"
                                title="Undo the last change"
                            >Undo</button>
                        </>
                    )}
                    <Menu items={[
                        !locked && { label: 'Import Positions from Roster', onClick: handleSyncPositionsFromRoster, title: 'Adds any position row Roster has that FA doesn\'t' },
                        { label: 'Export Candidates CSV', onClick: handleExport },
                        !locked && { label: 'Import Candidates CSV', file: { accept: '.csv', onFile: handleImport } },
                        { label: 'Download CSV Template', onClick: downloadTemplate, title: 'The columns, with worked rows showing the slot prefixes and arrival suffixes' },
                        !locked && faState.isOwn()
                            && { label: 'Reset Free Agency', tone: 'danger', onClick: () => setResetting(true) },
                        { label: 'Help', onClick: () => setHelp('fa') },
                    ]} />
                </div>
            </div>

            {resetting && (
                <ResetDialog title="Reset free agency?" message="Your free agency goes back to the official one."
                    seasonId={viewedSeason()?.id} stage="fa" onClose={() => setResetting(false)} />
            )}

            {pendingImport && (
                <ImportModal
                    title="Import these candidates?"
                    rows={pendingImport}
                    review={rows => reviewRosterRows(rows, getSessionTeam())}
                    note={reviewed => rosterNote(reviewed, state.positionConfig)}
                    spots={[...state.positionConfig.offense, ...state.positionConfig.defense].map(r => r.label).concat(SPECIALIST_IDS)}
                    onConfirm={applyImport}
                    onCancel={() => setPendingImport(null)}
                />
            )}

            {/* Every analyst wants to bring different players in, so a personal
                board is the normal case here and official is what the show
                settled on. Same three actions as the roster, same component. */}
            <MaintainerControl seasonId={viewedSeason()?.id ?? null} role="fa_state_v1"
                label="official free agency board" />
            <OfficialBar
                stageLabel="free agency board"
                isOwn={faState.isOwn()}
                official={!!faState.loadOfficial()}
                stamp={faState.officialStamp()}
                stampName={voiceName(faState.officialStamp()?.by)}
                canPublish={canEdit({ kind: 'stage', shared: true }) && canPublish() && mayPublish(viewedSeason()?.id, 'fa_state_v1')}
                readOnly={locked}
                onPublish={() => {
                    const ok = faState.publishOfficial(state);
                    setOfficialNote(ok ? 'This is now the official free agency board.' : 'Could not publish it.');
                }}
                onAdopt={() => {
                    const result = faState.adoptOfficial();
                    const fresh = faState.loadState();
                    if (fresh) history.reset(fresh);
                    setOfficialNote(result
                        ? (result.displaced
                            ? `Took the official board — ${result.displaced} candidate${result.displaced === 1 ? '' : 's'} moved to the cut panel.`
                            : 'Took the official board.')
                        : 'There is no official board to take.');
                }}
                onFill={() => {
                    const result = faState.fillFromOfficial();
                    const fresh = faState.loadState();
                    if (fresh) history.reset(fresh);
                    setOfficialNote(result
                        ? (result.filled ? `Filled ${result.filled} empty slot${result.filled === 1 ? '' : 's'} from official.` : 'Nothing to fill.')
                        : 'There is no official board to fill from.');
                }}
                displacedCount={faState.countDisplaced()}
            />
            {officialNote ? <div className="official-bar-note" role="status">{officialNote}</div> : null}
            <Toast message={toast?.message} tone={toast?.tone} onDismiss={dismissToast} />

            <DepthChartGrid
                readOnly={locked}
                showPracticeSquad={false}
                positionConfig={state.positionConfig}
                depthChart={state.depthChart}
                reserve={state.reserve}
                cuts={state.cuts}
                masterPlayers={masterPlayers}
                draftedPlayers={draftedPlayers}
                onMove={performMove}
                onRowMove={performRowMove}
                onDeletePosition={handleDeletePosition}
                onSlotsChange={handleSlotsChange}
                onAddPosition={setAddPositionPhase}
                showNeeds
                zoomLevel={zoomLevel}
                onInfoOpen={onInfoOpen}
            />

            <UnrankedModal
                key={`fa-add-${isAddOpen}`}
                isOpen={isAddOpen}
                onClose={() => setIsAddOpen(false)}
                onDraft={handleAddCandidate}
                mode="candidate"
                rosterRows={formRows(state.positionConfig)}
            />

            {addPositionPhase && (
                <TextPromptDialog
                    title={`Add ${addPositionPhase} position`}
                    placeholder="e.g. WR.Z"
                    onSubmit={handleAddPosition}
                    onCancel={() => setAddPositionPhase(null)}
                />
            )}
        </div>
    );
}

export default function FreeAgencyView(props) {
    // Null is your own; otherwise whose is being looked at.
    const [scope, setScope] = useState(null);
    const selector = <ChartSelector stage="fa_state_v1" label="free agency" scope={scope} onChange={setScope} />;
    if (!scope) return <OwnChart {...props} selector={selector} />;
    return (
        <ViewedChart key={scope} stage="fa_state_v1" scope={scope} brand="FREE AGENCY" title="NEEDS &amp; CANDIDATES" showPracticeSquad={false}
            selector={selector} masterPlayers={props.masterPlayers} draftedPlayers={props.draftedPlayers}
            onInfoOpen={props.onInfoOpen} />
    );
}
