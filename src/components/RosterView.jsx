import { ensureAllPlayers } from '../utils/seasonPlayers';
import MaintainerControl from './MaintainerControl';
import { mayPublish } from '../utils/roles';
import React, { useState, useCallback, useEffect } from 'react';
import useIsMobile from '../hooks/useIsMobile';
import { formatRosterList, parseRosterList, ROSTER_COLUMNS } from '../utils/rosterList';
import { applyRosterRows, reviewRosterRows, rosterNote, rowsFromChart } from '../utils/rosterImport';
import ImportModal from './ImportModal';
import {
    loadState, saveState, defaultState, followState, followPath,
    loadOfficial, isOwn, officialStamp, publishOfficial, adoptOfficial, fillFromOfficial, countDisplaced,
    canPublish,
    formRows, deletePositionRow,
    SPECIALIST_IDS, hasRosterSourceAdapter, fetchAdapterRoster, parseHTMLToRoster
} from '../utils/rosterState';
import * as faState from '../utils/faState';
import { movePlayer, moveRow, setSpots, addRow, placeSigning, tidy } from '../utils/chartEdits';
import UnrankedModal from './UnrankedModal';
import DepthChartGrid from './DepthChartGrid';
import ChartSelector from './ChartSelector';
import ViewedChart from './ViewedChart';
import { TextPromptDialog, ConfirmDialog } from './Dialogs';
import Toast from './Toast';
import Menu from './Menu';
import OfficialBar from './OfficialBar';
import { openMyCharts } from '../utils/openCharts';
import { viewedSeason } from '../utils/seasons';
import { syncFromStages, describeSync } from '../utils/rosterSync';
import { recordArrival } from '../utils/playerRegistry';
import { getSessionTeam } from '../utils/appSettings';
import { authorById } from '../utils/people';
import { canEdit } from '../utils/permissions';
import useUndoableState from '../hooks/useUndoableState';
import { TEAM_CONFIG } from '../constants';
import { downloadText } from '../utils/download';
import { readCsvFile } from '../utils/csvFile';

function CounterBox({ label, val, max, status, isLast, maxLabel }) {
    return (
        <div className={`roster-counter ${isLast ? 'last' : ''}`}>
            <div className="roster-counter-label">{label}</div>
            <div className={`roster-counter-value ${status}`}>{val} <span className="roster-counter-max">/ {maxLabel ?? max}</span></div>
        </div>
    );
}

// ── Main RosterView ────────────────────────────────────────────────────────
// Owns roster state/persistence/CSV/bootstrap; the grid itself (drag-and-drop,
// slots, specialists, IR, cuts) is DepthChartGrid.jsx, shared with Free Agency.
function OwnChart({ masterPlayers, draftedPlayers, onInfoOpen, selector }) {
    // Roster initialises like every other phase — silently, with no screen of
    // its own to get past. Seeded mode loads the real post-offseason roster;
    // clean mode loads last season's position structure with the slots empty,
    // so there is a depth chart to build into and "Sync from FA/Draft/UDFA"
    // has somewhere to place players. The import options that used to live on
    // the blocking bootstrap screen are in this view's menu instead.
    const [seeding, setSeeding] = useState(() => loadState() === null);
    const [pendingImport, setPendingImport] = useState(null);
    // Drawn again when the maintainer changes: publishing follows him.
    const [, setRoleHeard] = useState(0);
    const [isSignModalOpen, setIsSignModalOpen] = useState(false);
    const [isPasting, setIsPasting] = useState(false);
    const [pastedHtml, setPastedHtml] = useState('');
    const [addPositionPhase, setAddPositionPhase] = useState(null); // 'offense' | 'defense' | null
    const [showResetConfirm, setShowResetConfirm] = useState(false);
    const [toast, setToast] = useState(null); // { message, tone }
    // Bumped after anything touches the official chart. The bar reads through
    // the store, which React has no way to notice on its own.
    const [officialTick, setOfficialTick] = useState(0);
    // Stable identity: Toast's auto-dismiss timer keys off this, so an inline
    // arrow would restart the countdown on every render.
    const dismissToast = useCallback(() => setToast(null), []);
    // The depth-chart grid is desktop-wide by design (many position columns);
    // on a phone that means horizontal scrolling to reach most slots. `zoom`
    // (not transform:scale, which wouldn't shrink the actual scrollable
    // layout) lets a mobile user shrink the whole grid to fit more on screen.
    const isMobile = useIsMobile();
    const [zoomLevel, setZoomLevel] = useState(1);

    const [state, setUndoableState, history] = useUndoableState(() => {
        const loaded = loadState() ?? defaultState();
        if (!loaded.cuts) loaded.cuts = [];
        if (!loaded.reserve) loaded.reserve = [];
        return loaded;
    }, saveState);

    const setState = useCallback(next => {
        // Tidied on the way in, so what lands in state, history and storage is
        // one shape: an untidied snapshot came back different when undone.
        setUndoableState(prev => tidy(typeof next === 'function' ? next(prev) : next));
    }, [setUndoableState]);

    // Another device's write to this season's roster — a co-owner on a
    // second screen, or this same expert elsewhere. adoptRemote (not
    // setState) so it neither re-writes what storage already has nor lands
    // on the undo stack as something THIS browser's Undo button could revert.
    // `history` is a new object on every render; depending on it resubscribed forever.
    const { adoptRemote } = history;
    const followed = followPath();
    useEffect(() => {
        return followState(() => {
            const loaded = loadState() ?? defaultState();
            if (!loaded.cuts) loaded.cuts = [];
            if (!loaded.reserve) loaded.reserve = [];
            adoptRemote(tidy(loaded));
        });
    }, [followed, adoptRemote]);

    // One-shot: only runs when there is nothing saved and we're in seeded mode.
    // Any later edit writes state, so this never fires again and can't overwrite
    // real work. A failure drops through to the bootstrap screen rather than
    // leaving the view stuck on a spinner.
    useEffect(() => {
        if (!seeding) return;
        let cancelled = false;
        (async () => {
            try {
                // Seeding before the chart has arrived would take an unread roster for an empty one.
                const named = await openMyCharts();
                if (cancelled) return;
                if (!named) {
                    // Better an empty grid and a reason than a roster invented for a
                    // person the app cannot identify.
                    setToast({
                        message: 'Waiting for your session — sign in, or reload if this persists. Nothing has been changed.',
                        tone: 'error',
                    });
                    setSeeding(false);
                    return;
                }

                const already = loadState();
                // Shown, not saved: saving what was merely read would make it his own.
                if (already) { history.adoptRemote(already); setSeeding(false); return; }

                // Nothing to fall back to, and nothing to seed. The roster is in
                // the snapshot the seeder built; a store that holds none holds
                // none, and the empty grid plus the import options in the menu is
                // a usable view. This used to fetch the shipped roster.csv, which
                // the build no longer carries.
            } catch (err) {
                if (cancelled) return;
                // An empty grid plus the menu's import options is still a
                // usable view, so report and carry on.
                setToast({ message: `Couldn't load the roster: ${err.message}`, tone: 'error' });
            } finally {
                if (!cancelled) setSeeding(false);
            }
        })();
        return () => { cancelled = true; };
        // history.reset is stable (useCallback in useUndoableState); listing
        // the whole object would re-run this on every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [seeding]);

    // Signing is a roster move, not a draft pick.
    //
    // This used to call draftPlayer, which stamps the *current* pick number on
    // the player and advances the draft — so signing a free agent after nine
    // picks recorded him as pick ten. It also pushed the name onto `reserve`,
    // which is the injury-reserve pool, so every signing arrived injured.
    //
    // A signing now lands in the player's own position row: first free 53-man
    // slot, then practice squad, then that row's reserve column. Nothing
    // touches draft state; the arrival tag beside the name records how they
    // arrived, the same thing roster.csv encodes in its suffix.
    const handleSignPlayer = (customPlayer) => {
        const { id: linkedId, name, position, rosterRow, arrival = null, team, previousTeam, draftYear, draftRound } = customPlayer;
        const displayName = String(name).split(':')[0];

        // Team and previous team are facts about the player, so they go on his
        // record. How he arrived HERE is a fact about this roster, so it stays
        // on the slot.
        //
        // The form says who: the player picked from its list, or a new one.
        const signedId = linkedId;

        if (team || previousTeam || draftYear || draftRound) {
            const id = signedId;

            // Signing him HERE is what makes this his team — and it is also the
            // only moment his old one is still known. Writing the new team over
            // the old one without keeping it lost where he came from: Diego
            // Pounds arrived from Baltimore and his card then showed no
            // previous team at all. An explicitly typed one still wins.
            recordArrival(id, { team, previousTeam, draftYear, draftRound });
        }

        // Computed outside setState: an updater is deferred to the render
        // phase, so a result read back straight after it would be stale.
        const placed = placeSigning(state, {
            name: displayName, position, rosterRow, arrival, playerId: signedId ?? null,
        });
        setState(placed.state);

        if (placed.at === 'spot') {
            setToast({ message: `Signed ${displayName} — ${placed.spot}.`, tone: 'success' });
        } else if (placed.at === 'cuts') {
            const { holder, spot } = placed;
            setToast({
                message: `${displayName} is in the cut panel: ${holder
                    ? `${holder.name ?? holder} has the ${spot} spot`
                    : `no depth-chart row takes ${position}`}.`,
                tone: 'info',
            });
        } else {
            const chip = [...state.positionConfig.offense, ...state.positionConfig.defense]
                .find(p => p.id === placed.rowId);
            const where = { 53: '53-man', ps: 'practice squad', r: 'reserve' }[placed.at];
            setToast({ message: `Signed ${displayName} — ${chip?.label ?? position}, ${where}.`, tone: 'success' });
        }
    };

    const performMove = useCallback((src, dst) => {
        if (src.posId === dst.posId && src.slotIdx === dst.slotIdx) return;
        setState(prev => movePlayer(prev, src, dst));
    }, [setState]);

    const handleAddPosition = (label) => {
        if (!label || !addPositionPhase) return;
        setState(prev => addRow(prev, addPositionPhase, label));
        setAddPositionPhase(null);
    };

    const handleSlotsChange = (id, val) => setState(prev => setSpots(prev, id, val));

    const handleDeletePosition = (phase, posId) => {
        setState(prev => deletePositionRow(prev, phase, posId));
    };

    const performRowMove = useCallback((srcIdx, srcPhase, dstIdx, dstPhase) => {
        if (isNaN(srcIdx)) return;
        setState(prev => moveRow(prev, srcIdx, srcPhase, dstIdx, dstPhase));
    }, [setState]);

    // An import is a proposal: every row is reviewed before anything is stored.
    const handleBootstrap = async (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        const rows = parseRosterList(await readCsvFile(file));
        if (!rows.length) {
            setToast({ message: 'No players found in that file. It needs a name column.', tone: 'error' });
            return;
        }
        await ensureAllPlayers();
        setPendingImport({ rows, layout: state.positionConfig });
    };

    // A pasted or fetched chart brings its own position rows.
    const reviewChart = async (parsed) => {
        const rows = rowsFromChart(parsed);
        if (!rows.length) throw new Error('No players found in that source.');
        await ensureAllPlayers();
        setPendingImport({ rows, layout: parsed.positionConfig });
    };

    const applyImport = (reviewed) => {
        history.reset(applyRosterRows(reviewed, pendingImport.layout, getSessionTeam()));
        setPendingImport(null);
    };

    const handleFetchAdapter = async () => {
        try {
            await reviewChart(await fetchAdapterRoster());
        } catch (err) {
            setToast({ message: 'Failed to fetch roster: ' + err.message, tone: 'error' });
        }
    };


    const downloadTemplate = () => {
        downloadText('roster_template.csv', `${ROSTER_COLUMNS.join(',')}\n`);
    };


    const handleExport = () => {
        const csv = formatRosterList(state);
        downloadText('roster.csv', csv);
    };

    // Explicit, anytime-runnable, additive-only: pulls FA's candidates,
    // the user's own real draft picks, and UDFA signings into empty 53-man
    // slots. Never overwrites an occupied slot or removes anything — safe
    // to run repeatedly as new picks/signings/candidates accumulate without
    // losing hand-edits made in Roster between runs. Never writes to FA's
    // own state (read-only via faState.loadState()).
    /**
     * Publishing, taking and filling — the three ways this roster meets the
     * official one. Each re-reads through the store rather than trusting what
     * is on screen, and each reports what it did: a state that changes with no
     * explanation is how this app has lied before.
     */
    const handlePublish = () => {
        if (!publishOfficial(state)) {
            setToast({ message: 'Could not publish this roster as official.', tone: 'error' });
            return;
        }
        setOfficialTick(t => t + 1);
        setToast({ message: 'This is now the official roster.', tone: 'success' });
    };

    const handleAdopt = () => {
        const result = adoptOfficial();
        if (!result) {
            setToast({ message: 'There is no official roster to take.', tone: 'error' });
            return;
        }
        const fresh = loadState();
        if (fresh) history.reset(fresh);
        setOfficialTick(t => t + 1);
        setToast({
            message: result.displaced
                ? `Took the official roster — ${result.displaced} player${result.displaced === 1 ? '' : 's'} moved to the cut panel.`
                : 'Took the official roster.',
            tone: 'success',
        });
    };

    const handleFill = () => {
        const result = fillFromOfficial();
        if (!result) {
            setToast({ message: 'There is no official roster to fill from.', tone: 'error' });
            return;
        }
        const fresh = loadState();
        if (fresh) history.reset(fresh);
        setOfficialTick(t => t + 1);
        setToast({
            message: result.filled ? `Filled ${result.filled} empty slot${result.filled === 1 ? '' : 's'} from official.` : 'Nothing to fill — every slot official has is already taken.',
            tone: result.filled ? 'success' : 'info',
        });
    };

    const handleSyncFromStages = () => {
        const result = syncFromStages({ state, fa: faState.loadState(), draftedPlayers });
        if (result.changed) setState(result.next);
        setToast(describeSync(result));
    };

    const handlePasteHtml = async () => {
        if (!pastedHtml.trim()) return;
        try {
            await reviewChart(parseHTMLToRoster(pastedHtml));
            setIsPasting(false);
        } catch (err) { setToast({ message: 'Could not parse pasted roster: ' + err.message, tone: 'error' }); }
    };

    // The paste-source flow is a modal now rather than a whole-screen mode,
    // so the depth chart stays visible behind it.
    const pasteDialog = isPasting && (
        <div className="modal-overlay" onClick={() => setIsPasting(false)}>
            <div className="modal-content roster-paste-box" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h2>Paste depth chart source</h2>
                    <button className="close-btn" onClick={() => setIsPasting(false)}>&times;</button>
                </div>
                <textarea
                    className="roster-paste-textarea"
                    placeholder="Paste the page source (Ctrl+U on the depth chart page)..."
                    value={pastedHtml}
                    onChange={e => setPastedHtml(e.target.value)}
                />
                <div className="modal-footer">
                    <button onClick={() => setIsPasting(false)} className="cancel-pill">Cancel</button>
                    <button onClick={handlePasteHtml} className="save-pill" disabled={!pastedHtml.trim()}>Process</button>
                </div>
            </div>
        </div>
    );

    const { positionConfig, depthChart, reserve, cuts } = state;
    let oCount = 0, dCount = 0, psCount = 0, total = 0;

    // "REMAINING NEEDS" itself is computed and rendered inside DepthChartGrid
    // now (it needs the same per-position slot counts this loop derives) —
    // this copy is only for the toolbar's 53-man/PS/Total counters above.
    const calculateStats = (positions) => {
        positions.forEach(p => {
            const slots = depthChart[p.id] ?? [];
            const s53 = Math.max(p.slots53, 1);
            slots.forEach((s, i) => {
                if (s) {
                    total++;
                    if (i < s53) { if (positions === positionConfig.offense) oCount++; else dCount++; }
                    else if (i < s53 + 3) psCount++;
                }
            });
        });
    };
    calculateStats(positionConfig.offense);
    calculateStats(positionConfig.defense);

    let destined53 = oCount + dCount;
    SPECIALIST_IDS.forEach(id => {
        const s = depthChart[id]?.[0];
        if (s) { destined53++; total++; }
    });
    total += reserve.length;

    const counterStatus = (val, max) => {
        if (val === max) return 'status-ok';
        if (val < max) return 'status-under';
        return 'status-over';
    };

    return (
        <div className="roster-view">
            {/* Toolbar — visually matches the Draft view's top-panel */}
            <div className="top-panel">
                <div className="roster-brand">
                    <span className="roster-brand-name">{TEAM_CONFIG.nickname.toUpperCase()}</span>
                    <span className="roster-brand-sub">DEPTH CHART</span>
                </div>

                <div style={{ width: '20px' }} />

                {selector}

                <div style={{ flex: 1 }} />

                <div className="roster-counters">
                    <CounterBox label="53-MAN" val={destined53} max={53} status={counterStatus(destined53, 53)} />
                    {/* 16 + 1: an International Pathway player is an exemption
                        to the practice-squad limit, not a player who has to
                        occupy one of the sixteen. He stays wherever he is on
                        the chart; the ALLOWANCE is what changes. */}
                    <CounterBox label="PRACTICE SQUAD" val={psCount} max={17} status={counterStatus(psCount, 17)} maxLabel="16+1" />
                    <CounterBox label="TOTAL SQUAD" val={total} max={91} status={counterStatus(total, 91)} isLast maxLabel="90+1" />
                </div>

                <div className="top-actions">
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
                    <button onClick={() => setIsSignModalOpen(true)} className="action-pill">+ Sign Player</button>
                    <button
                        onClick={history.undo}
                        disabled={!history.canUndo}
                        className="action-pill undo-pill"
                        title="Undo the last change"
                    >Undo</button>
                    <Menu items={[
                        // The load/import options that used to be a blocking
                        // "initialize roster" screen.
                        { label: 'Sync from FA/Draft/UDFA', onClick: handleSyncFromStages, title: 'Fill empty slots from FA candidates, draft picks, and UDFA signings — never overwrites' },
                        hasRosterSourceAdapter() && { label: 'Auto-Fetch Depth Chart', onClick: handleFetchAdapter },
                        { label: 'Paste Depth Chart Source…', onClick: () => setIsPasting(true) },
                        { label: 'Import Roster CSV…', file: { accept: '.csv', onFile: handleBootstrap } },
                        { label: 'Download CSV Template…', onClick: downloadTemplate, title: 'The columns, with worked rows showing the slot prefixes and arrival suffixes' },
                        { label: 'Export Roster CSV…', onClick: handleExport },
                        { label: 'Clear Roster…', onClick: () => setShowResetConfirm(true), tone: 'danger' },
                    ]} />
                </div>
            </div>

            {pendingImport && (
                <ImportModal
                    title="Import this roster?"
                    rows={pendingImport.rows}
                    review={rows => reviewRosterRows(rows, getSessionTeam())}
                    note={reviewed => rosterNote(reviewed, pendingImport.layout)}
                    spots={[...pendingImport.layout.offense, ...pendingImport.layout.defense].map(r => r.label).concat(SPECIALIST_IDS)}
                    onConfirm={applyImport}
                    onCancel={() => setPendingImport(null)}
                />
            )}

            <MaintainerControl seasonId={viewedSeason()?.id ?? null} role="rosterState"
                label="official roster" onChange={() => setRoleHeard(n => n + 1)} />
            <OfficialBar
                stageLabel="roster"
                isOwn={isOwn()}
                official={!!loadOfficial()}
                stamp={officialStamp()}
                stampName={authorById(officialStamp()?.by)?.name ?? null}
                canPublish={canEdit({ kind: 'stage' }) && canPublish() && mayPublish(viewedSeason()?.id, 'rosterState')}
                onPublish={handlePublish}
                onAdopt={handleAdopt}
                onFill={handleFill}
                displacedCount={countDisplaced()}
                key={officialTick}
            />

            <DepthChartGrid
                positionConfig={positionConfig}
                depthChart={depthChart}
                reserve={reserve}
                cuts={cuts}
                masterPlayers={masterPlayers}
                draftedPlayers={draftedPlayers}
                onMove={performMove}
                onRowMove={performRowMove}
                onDeletePosition={handleDeletePosition}
                onSlotsChange={handleSlotsChange}
                onAddPosition={setAddPositionPhase}
                zoomLevel={zoomLevel}
                onInfoOpen={onInfoOpen}
            />

            <UnrankedModal key={`sign-${isSignModalOpen}`} isOpen={isSignModalOpen} onClose={() => setIsSignModalOpen(false)} onDraft={handleSignPlayer} mode="roster"
                rosterRows={formRows(state.positionConfig)} />

            {addPositionPhase && (
                <TextPromptDialog
                    title={`Add ${addPositionPhase === 'offense' ? 'Offense' : 'Defense'} Position`}
                    placeholder="Position label (e.g. WR.Z)"
                    onSubmit={handleAddPosition}
                    onCancel={() => setAddPositionPhase(null)}
                />
            )}

            {pasteDialog}

            {showResetConfirm && (
                <ConfirmDialog
                    title="Clear the roster?"
                    message="Empties every slot, the practice squad, injury reserve and the cut list, leaving the position rows in place to rebuild into."
                    confirmLabel="Clear it"
                    onConfirm={() => {
                        // Keep the position rows: an empty depth chart with no
                        // rows has nowhere for Sync — or you — to put anyone.
                        history.reset({
                            ...state,
                            depthChart: Object.fromEntries(Object.keys(state.depthChart).map(id => [id, []])),
                            reserve: [],
                            cuts: [],
                        });
                        setShowResetConfirm(false);
                    }}
                    onCancel={() => setShowResetConfirm(false)}
                />
            )}

            <Toast message={toast?.message} tone={toast?.tone} onDismiss={dismissToast} />
        </div>
    );
}

export default function RosterView(props) {
    // Null is your own; otherwise whose is being looked at.
    const [scope, setScope] = useState(null);
    const selector = <ChartSelector stage="rosterState" label="roster" scope={scope} onChange={setScope} />;
    if (!scope) return <OwnChart {...props} selector={selector} />;
    return (
        <ViewedChart key={scope} stage="rosterState" scope={scope} brand={TEAM_CONFIG.nickname.toUpperCase()} title="DEPTH CHART"
            selector={selector} masterPlayers={props.masterPlayers} draftedPlayers={props.draftedPlayers}
            onInfoOpen={props.onInfoOpen} />
    );
}
