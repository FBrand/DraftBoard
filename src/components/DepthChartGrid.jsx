import React, { useState, useCallback } from 'react';
import {
    DndContext, DragOverlay, useDraggable, useDroppable,
    useSensor, useSensors, MouseSensor, TouchSensor
} from '@dnd-kit/core';
import { SPECIALIST_IDS, POS_TRANSLATIONS } from '../utils/rosterState';
import { buildNameIndex, findMatchingIndex } from '../utils/nameMatcher';
import { slotIdentity } from '../utils/formatName';
import { isUndraftedSigning, isDraftPick } from '../utils/draftPhase';

const PS_SLOTS = 3;

// ── Helper: Pick to Round ──────────────────────────────────────────────
function getRoundFromPick(pick) {
    const p = parseInt(pick);
    if (isNaN(p)) return null;
    if (p <= 32) return 1;
    if (p <= 64) return 2;
    if (p <= 100) return 3;
    if (p <= 135) return 4;
    if (p <= 175) return 5;
    if (p <= 210) return 6;
    return 7;
}

function zoneClass(zone, isNeed) {
    if (zone) return `zone-${zone}`;
    return isNeed ? 'zone-need' : '';
}

// slotMeta runs once per rendered slot — dozens of times per render — and
// each call name-matches against the full masterPlayers/draftedPlayers
// lists. Caching each list's name index by reference (safe: both come from
// useDraftState, which always replaces rather than mutates these arrays)
// turns that from a per-cell rebuild into a one-time-per-render-pass cost.
const idIndexCache = new WeakMap();
function getOrBuildIdIndex(list) {
    if (!list) return null;
    let map = idIndexCache.get(list);
    if (!map) {
        map = new Map();
        list.forEach((p) => {
            const id = p?.playerId ?? p?.id;
            if (id && !map.has(id)) map.set(id, p);
        });
        idIndexCache.set(list, map);
    }
    return map;
}

const nameIndexCache = new WeakMap();
function getOrBuildIndex(list) {
    if (!list) return [];
    let idx = nameIndexCache.get(list);
    if (!idx) {
        idx = buildNameIndex(list);
        nameIndexCache.set(list, idx);
    }
    return idx;
}

function slotMeta(slot, masterPlayers, draftedPlayers) {
    // The arrival tag lives beside the name now rather than inside it, so
    // the name stays a clean identity. slotIdentity reads either shape.
    const { displayName, suffix, nameColor } = slotIdentity(slot);

    const findByRobustName = (list) => {
        if (!list) return null;
        const idx = findMatchingIndex(displayName, getOrBuildIndex(list));
        return idx !== -1 ? list[idx] : null;
    };
    // The slot says who he IS now. Ask that first and the fuzzy match never
    // runs — it stays as the fallback for slots written before ids existed,
    // and for anybody the registry has no record of.
    const findById = (list) => {
        if (!slot?.playerId || !list) return null;
        return getOrBuildIdIndex(list)?.get(slot.playerId) ?? null;
    };
    const draftData = findById(draftedPlayers) || findById(masterPlayers)
        || findByRobustName(draftedPlayers) || findByRobustName(masterPlayers);

    let topLabel = suffix || '';
    if (draftData && (draftData.round || draftData.pickNumber)) {
        // `round` on a board player is the round somebody PROJECTED him in, not
        // the round he went in. For a player who was never taken those are not
        // the same thing at all: Diego Pounds sat in the fifth round of the
        // board and signed as an undrafted free agent, and the slot labelled
        // him R5 — a round he was never picked in, on a roster card, where
        // every other number means something that actually happened.
        if (isUndraftedSigning(draftData)) {
            topLabel = 'UDFA';
        } else {
            const r = draftData.round || getRoundFromPick(draftData.pickNumber);
            const p = draftData.pickNumber;
            if (r && p && !isNaN(parseInt(p))) topLabel = `R${r}: ${p}`;
            else if (isDraftPick(draftData) && r) topLabel = `R${r}`;
            else if (p) topLabel = !isNaN(parseInt(p)) ? `PICK ${p}` : p;
            // No pick and no proof he was drafted: say nothing rather than
            // present a projection as history.
            else topLabel = suffix || '';
        }
    } else if (suffix && /^\d+$/.test(suffix)) {
        topLabel = `R${suffix}`;
    }

    const rawPos = draftData?.position || '';
    const displayPos = POS_TRANSLATIONS[rawPos] || rawPos;

    // findById already resolved this above when the slot carries a playerId;
    // carrying the id on rather than discarding it is what lets onInfoOpen
    // hand PlayerInfoModal an exact match instead of a name for it to
    // re-resolve (and possibly miss, on a name shared by two players).
    const id = draftData?.id ?? draftData?.playerId ?? null;

    return { displayName, nameColor, topLabel, displayPos, id };
}

// ── Shared card content (also reused by the DragOverlay clone) ────────────
function SlotCardContent({ displayName, nameColor, topLabel, displayPos, small, className }) {
    return (
        <div className={className ?? 'rv-slot-content'}>
            <span
                className="rv-slot-name"
                style={small ? { color: nameColor, fontSize: '0.85rem', fontWeight: 800 } : { color: nameColor }}
            >
                {displayName}
            </span>
            <div className="rv-slot-meta">
                <span className="rv-slot-tag">{topLabel}</span>
                <span className="rv-slot-pos">{displayPos}</span>
            </div>
        </div>
    );
}

// ── Slot cell ─────────────────────────────────────────────────────────────
// Draggable (when filled) and droppable (always) share the same logical id
// but separate dnd-kit registries (useDraggable/useDroppable each track
// their own id namespace), so reusing `posId::slotIdx` for both is safe.
// onInfoOpen: opens the read-only player info card. Wired to BOTH right-click
// and a plain tap/click, deliberately: dnd-kit's TouchSensor already claims
// press-and-hold to start a drag, so long-press isn't available here the way
// it is on draft-board cards, and a plain click was otherwise unused on these
// slots. MouseSensor's 8px distance activation means a click without movement
// never starts a drag, so the two don't collide.
function SlotCell({ slot, zone, posId, slotIdx, targetZone, onInfoOpen, masterPlayers, draftedPlayers }) {
    const isNeed = !slot && zone === '53';
    const meta = slotMeta(slot, masterPlayers, draftedPlayers);
    const resolvedZone = targetZone ?? zone;
    const cellId = `${posId}::${slotIdx}`;

    const openInfo = (e) => {
        if (!slot || !onInfoOpen) return;
        e.preventDefault();
        // Roster slots store a name + zone, not a player record, but slotMeta
        // already resolved an id above (findById, before its name fallback)
        // whenever the slot has one — pass it on rather than making
        // PlayerInfoModal re-resolve from the bare name a second time.
        onInfoOpen({ name: meta.displayName, position: meta.displayPos, id: meta.id });
    };

    const { setNodeRef: setDropRef, isOver } = useDroppable({
        id: `drop-${cellId}`,
        data: { kind: 'item', posId, slotIdx, targetZone: resolvedZone },
    });
    const { attributes, listeners, setNodeRef: setDragRef, isDragging } = useDraggable({
        id: `drag-${cellId}`,
        disabled: !slot,
        data: { kind: 'item', posId, slotIdx, slot },
    });

    return (
        <div
            ref={node => { setDropRef(node); setDragRef(node); }}
            {...(slot ? listeners : {})}
            {...(slot ? attributes : {})}
            onClick={openInfo}
            onContextMenu={openInfo}
            className={`rv-slot ${slot ? 'filled' : 'empty-square'} ${zoneClass(slot?.zone ?? zone, isNeed)} ${isOver ? 'drag-over' : ''} ${isDragging ? 'dragging-source' : ''}`}
            style={slot ? { cursor: 'grab' } : undefined}
        >
            {slot ? (
                <SlotCardContent {...meta} />
            ) : (
                <span className="rv-slot-add-icon">+</span>
            )}
        </div>
    );
}

// ── Single row — [pos+ctrl | 53-man | (PS) | Reserve] ───────────────────────
//
// Free agency has no practice squad. A candidate is somebody you might
// acquire; where he would eventually sit is a roster question, and offering a
// PS column there asked it a stage too early. The column is HIDDEN rather than
// removed from the model — the slot indices stay where they are, so the same
// state can be read by Roster, which does have one.
// The row-header cell is a drop target for reordering, but only its position
// label is a drag handle — keeping the delete/±count buttons outside the
// drag listeners avoids any pointerdown conflict between "click a button"
// and "start dragging the row".
function DepthRow({ posConfig, slots, idx, phase, onConfigChange, onDeletePosition, masterPlayers, draftedPlayers, onInfoOpen, showPracticeSquad = true }) {
    const { id, label, slots53 } = posConfig;
    const rowParity = idx % 2 === 0 ? 'odd' : '';
    const rowId = `${phase}::${idx}`;

    const { setNodeRef: setDropRef, isOver } = useDroppable({
        id: `drop-row-${rowId}`,
        data: { kind: 'row', idx, phase },
    });
    const { attributes, listeners, setNodeRef: setDragRef, isDragging } = useDraggable({
        id: `drag-row-${rowId}`,
        data: { kind: 'row', idx, phase, label },
    });

    // Build slot arrays for each zone.
    //
    // Every zone renders a CONTIGUOUS window of array indices, so a slot's
    // rendered position always equals its index in `slots`. Cutting or
    // dragging a player out leaves a null hole mid-array, and two earlier
    // bugs both came from treating those holes as if they didn't exist:
    // the practice-squad list skipped holes but then derived the trailing
    // empty cell's index from how many items it had *rendered*, so with a
    // hole present that index collided with a real occupied slot (giving
    // two cells the same droppable id — an empty cell that, when dropped
    // on, hit the occupied slot instead); and the reserve list stopped at
    // the first hole, hiding every player after it, so moving a reserve
    // player one cell down made him vanish.
    // A row whose target is missing must still render. Math.max(undefined, 1)
    // is NaN, Array.from({length: NaN}) is empty, and the row would come up
    // with no 53-man slots at all and NaN on its counter — invisible rather
    // than obviously broken, which is worse.
    const s53 = Math.max(Number(slots53) || 0, 1);
    const slots53Items = Array.from({ length: s53 }, (_, i) => ({ slot: slots[i] || null, zone: '53', idx: i }));

    // Practice squad shows everyone in it plus ONE empty cell to drop into —
    // not all PS_SLOTS every time, which left three "+" boxes on every empty
    // row. Holes before the last occupant are still rendered, so indices keep
    // matching positions.
    const psStart = s53;
    let psLastOccupied = -1;
    for (let i = 0; i < PS_SLOTS; i++) { if (slots[psStart + i]) psLastOccupied = i; }
    const psCount = Math.min(PS_SLOTS, psLastOccupied + 2);
    const psItems = Array.from({ length: psCount }, (_, i) => ({ slot: slots[psStart + i] || null, zone: 'ps', idx: psStart + i }));

    // Reserve has no fixed cap, so its window runs to the last occupied
    // index (scanning the whole tail, not stopping at the first hole) plus
    // one trailing empty cell to drop into.
    //
    // Free agency has no practice squad, so its reserve is everything after the
    // 53: whoever is stored there is drawn, without boxes for the gaps.
    const rStart = showPracticeSquad ? s53 + PS_SLOTS : s53;
    let rLastOccupied = -1;
    for (let i = rStart; i < slots.length; i++) { if (slots[i]) rLastOccupied = i; }
    const rCount = (rLastOccupied === -1 ? 0 : rLastOccupied - rStart + 1) + 1;
    let rItems = Array.from({ length: rCount }, (_, i) => ({ slot: slots[rStart + i] || null, zone: 'r', idx: rStart + i }));
    if (!showPracticeSquad) {
        const free = rItems.find(item => !item.slot).idx;
        rItems = [
            ...rItems.filter(item => item.slot).map(item => ({ ...item, slot: { ...item.slot, zone: 'r' } })),
            { slot: null, zone: 'r', idx: free },
        ];
    }

    return (
        <React.Fragment>
            {/* Col 1: Pos label + - N + controller */}
            <div
                ref={setDropRef}
                className={`rv-row-cell rv-pos-cell ${rowParity} ${isOver ? 'drag-over' : ''}`}
            >
                <button
                    className="rv-delete-pos"
                    title={`Remove ${label}`}
                    onClick={e => { e.stopPropagation(); onDeletePosition(); }}
                >✕</button>
                <div
                    ref={setDragRef}
                    {...listeners}
                    {...attributes}
                    className={`rv-pos-label ${isDragging ? 'dragging-source' : ''}`}
                    style={{ cursor: 'grab' }}
                >
                    {label}
                </div>
                <div className="rv-pos-ctrl">
                    <button onClick={e => { e.stopPropagation(); onConfigChange(Math.max(0, s53 - 1)); }} className="rv-ctrl-btn">-</button>
                    <span className="rv-pos-count">{s53}</span>
                    <button onClick={e => { e.stopPropagation(); onConfigChange(Math.min(6, s53 + 1)); }} className="rv-ctrl-btn">+</button>
                </div>
            </div>

            {/* Col 2: 53-Man */}
            <div className={`rv-row-cell ${rowParity}`}>
                {slots53Items.map(item => (
                    <SlotCell key={item.idx} slot={item.slot} zone={item.zone} posId={id} slotIdx={item.idx} targetZone="53" masterPlayers={masterPlayers} draftedPlayers={draftedPlayers} onInfoOpen={onInfoOpen} />
                ))}
            </div>

            {/* Col 3: Practice Squad — absent in free agency */}
            {showPracticeSquad && (
            <div className={`rv-row-cell ${rowParity}`}>
                {psItems.map(item => (
                    <SlotCell key={item.idx} slot={item.slot} zone={item.zone} posId={id} slotIdx={item.idx} targetZone="ps" masterPlayers={masterPlayers} draftedPlayers={draftedPlayers} onInfoOpen={onInfoOpen} showPracticeSquad={showPracticeSquad} />
                ))}
            </div>
            )}

            {/* Col 4: Reserve */}
            <div className={`rv-row-cell last ${rowParity}`}>
                {rItems.map(item => (
                    <SlotCell key={item.idx} slot={item.slot} zone={item.zone} posId={id} slotIdx={item.idx} targetZone="r" masterPlayers={masterPlayers} draftedPlayers={draftedPlayers} onInfoOpen={onInfoOpen} />
                ))}
            </div>
        </React.Fragment>
    );
}

// ── Specialist cell ────────────────────────────────────────────────────────
// No explicit targetZone here (matches prior behavior): makeSlot()'s default
// zone param ('53') is what a moved player lands with, since specialists
// aren't tracked as a distinct zone.
/**
 * Punter, kicker, long snapper.
 *
 * They are one-slot position rows wearing a different layout, and they used to
 * be a hand-rolled copy of SlotCell that had drifted: no click handler, so the
 * only three players on the roster whose card could not be opened were these.
 * The label stays; the card underneath is the same one every other player gets.
 */
function SpecialistCell({ id, slot, masterPlayers, draftedPlayers, onInfoOpen }) {
    const label = { P: 'Punter', K: 'Kicker', LS: 'Long Snapper' }[id] ?? id;

    return (
        <div className={`rv-specialist ${slot ? 'filled' : ''}`}>
            <div className="rv-specialist-label">{label}</div>
            {/* Always a cell, filled or not. Rendering a "NEED" label instead of
                one when the slot was empty left the three positions you are
                most likely to be filling with nowhere to drop a player. An
                empty 53 cell already reads as a need on its own. */}
            <SlotCell
                slot={slot}
                zone="53"
                posId={id}
                slotIdx={0}
                masterPlayers={masterPlayers}
                draftedPlayers={draftedPlayers}
                onInfoOpen={onInfoOpen}
            />
        </div>
    );
}

// ── Roster Side Panel ── Cut panel only (IR is at bottom of main content)
function RosterSidebar({ cuts, onSign, signLabel, masterPlayers, draftedPlayers, onInfoOpen }) {
    const { setNodeRef, isOver } = useDroppable({
        id: 'drop-cut-zone',
        data: { kind: 'item', posId: '__cut__', slotIdx: cuts.length, targetZone: 'cut' },
    });
    return (
        <div className="roster-sidebar">
            {onSign && <button onClick={onSign} className="action-pill roster-sign-btn">{signLabel}</button>}

            <div ref={setNodeRef} className={`roster-cuts ${isOver ? 'drag-over' : ''}`}>
                <div className="roster-cuts-label">CUT PANEL — {cuts.length}</div>
                <div className="roster-cuts-list">
                    {cuts.map((cut, i) => (
                        <SlotCell
                            // A cut is a slot now — it used to be a bare name,
                            // which is why a player came back from the cut
                            // panel stripped of how he arrived. Old saves still
                            // hold strings.
                            key={i}
                            slot={typeof cut === 'string' ? { name: cut, zone: 'cut' } : { ...cut, zone: 'cut' }}
                            zone="cut" posId="__cut__" slotIdx={i} targetZone="cut"
                            masterPlayers={masterPlayers} draftedPlayers={draftedPlayers} onInfoOpen={onInfoOpen}
                        />
                    ))}
                </div>
            </div>
        </div>
    );
}

function IRDropZone({ reserve, masterPlayers, draftedPlayers, onInfoOpen, label = 'INJURY RESERVE' }) {
    const { setNodeRef, isOver } = useDroppable({
        id: 'drop-ir-zone',
        data: { kind: 'item', posId: '__ir__', slotIdx: reserve.length, targetZone: 'ir' },
    });
    return (
        <div ref={setNodeRef} className={`roster-ir ${isOver ? 'drag-over' : ''}`}>
            {/* Being in this list IS the injury. Dropping a player here puts him
                on it and dragging him out takes him off, which is the whole
                interaction — there was briefly a button here doing the second
                half, which is a second way to say something the drag already
                says. */}
            <div className="roster-ir-label">{label} — {reserve.length}</div>
            <div className="roster-ir-list">
                {reserve.map((entry, i) => (
                    <SlotCell
                        key={i}
                        // Slots now, names in older saves — see the cut panel.
                        slot={typeof entry === 'string' ? { name: entry, zone: 'ir' } : { ...entry, zone: 'ir' }}
                        zone="ir" posId="__ir__" slotIdx={i} targetZone="ir"
                        masterPlayers={masterPlayers} draftedPlayers={draftedPlayers} onInfoOpen={onInfoOpen} />
                ))}
            </div>
        </div>
    );
}

function DepthHeader({ showPracticeSquad = true }) {
    return (
        <React.Fragment>
            <div className="rv-h">Pos</div>
            {/* In free agency the 53 is only a projection (SPEC §12.4). */}
            <div className="rv-h" style={{ textAlign: 'left', paddingLeft: 10 }}>{showPracticeSquad ? '53-Man' : 'Projected 53'}</div>
            {showPracticeSquad && <div className="rv-h" style={{ textAlign: 'left', paddingLeft: 10 }}>Practice Squad</div>}
            <div className="rv-h" style={{ textAlign: 'left', paddingLeft: 10 }}>Reserve</div>
        </React.Fragment>
    );
}

/**
 * Shared depth-chart grid: position rows with 53-man/practice-squad/reserve
 * slots, specialists, an IR zone, and a cuts sidebar — all drag-and-drop via
 * @dnd-kit (mouse distance-activated, touch delay-activated so a quick swipe
 * still scrolls normally; see the sensors below). Originally RosterView.jsx's
 * own internals; extracted so Free Agency's candidate board can render the
 * identical grid against its own state, per
 * /home/dev/.claude/plans/structured-growing-cat.md.
 *
 * Callers own their own state shape (positionConfig/depthChart/reserve/cuts)
 * and mutation logic — this component only renders and reports completed
 * drag operations via onMove/onRowMove.
 */
export default function DepthChartGrid({
    positionConfig, depthChart, reserve, cuts,
    masterPlayers, draftedPlayers,
    onMove, onRowMove, onDeletePosition, onSlotsChange, onAddPosition,
    onSignClick, signButtonLabel = '+ SIGN PLAYER',
    zoomLevel = 1, showNeeds = true, onInfoOpen, showPracticeSquad = true,
}) {
    const sensors = useSensors(
        useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
        useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    );
    const [activeDragData, setActiveDragData] = useState(null);

    const handleDragStart = useCallback(({ active }) => {
        setActiveDragData(active.data.current ?? null);
    }, []);

    const handleDragEnd = useCallback(({ active, over }) => {
        setActiveDragData(null);
        if (!over) return;
        const src = active.data.current;
        const dst = over.data.current;
        if (!src || !dst || src.kind !== dst.kind) return;

        if (src.kind === 'row') {
            onRowMove(src.idx, src.phase, dst.idx, dst.phase);
        } else {
            onMove(src, dst);
        }
    }, [onMove, onRowMove]);

    const handleDragCancel = useCallback(() => setActiveDragData(null), []);

    let oCount = 0, dCount = 0, needs = 0;
    const calculateNeeds = (positions, isOffense) => {
        positions.forEach(p => {
            const slots = depthChart[p.id] ?? [];
            const s53 = Math.max(p.slots53, 1);
            slots.forEach((s, i) => {
                if (s && i < s53) { if (isOffense) oCount++; else dCount++; }
                else if (!s && i < s53) needs++;
            });
            for (let i = slots.length; i < s53; i++) needs++;
        });
    };
    calculateNeeds(positionConfig.offense, true);
    calculateNeeds(positionConfig.defense, false);
    SPECIALIST_IDS.forEach(id => { if (!depthChart[id]?.[0]) needs++; });

    return (
        <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd} onDragCancel={handleDragCancel}>
            <div className="roster-body" style={{ zoom: zoomLevel }}>
                <div className="roster-main">
                    <div className="roster-section-header">
                        <div className="roster-section-title">OFFENSE</div>
                        <div className="roster-section-count">{oCount}</div>
                        <button onClick={() => onAddPosition('offense')} className="action-pill">+ Add Position</button>
                    </div>
                    <div className={`roster-grid${showPracticeSquad ? '' : ' no-ps'}`}>
                        <DepthHeader showPracticeSquad={showPracticeSquad} />
                        {positionConfig.offense.map((p, idx) => (
                            <DepthRow key={p.id} idx={idx} phase="offense" posConfig={p} slots={depthChart[p.id] ?? []} onConfigChange={val => onSlotsChange(p.id, val)} onDeletePosition={() => onDeletePosition('offense', p.id)} masterPlayers={masterPlayers} draftedPlayers={draftedPlayers} onInfoOpen={onInfoOpen} showPracticeSquad={showPracticeSquad} />
                        ))}
                    </div>

                    <div className="roster-section-header" style={{ marginTop: 60 }}>
                        <div className="roster-section-title">DEFENSE</div>
                        <div className="roster-section-count">{dCount}</div>
                        <button onClick={() => onAddPosition('defense')} className="action-pill">+ Add Position</button>
                    </div>
                    <div className={`roster-grid${showPracticeSquad ? '' : ' no-ps'}`}>
                        <DepthHeader showPracticeSquad={showPracticeSquad} />
                        {positionConfig.defense.map((p, idx) => (
                            <DepthRow key={p.id} idx={idx} phase="defense" posConfig={p} slots={depthChart[p.id] ?? []} onConfigChange={val => onSlotsChange(p.id, val)} onDeletePosition={() => onDeletePosition('defense', p.id)} masterPlayers={masterPlayers} draftedPlayers={draftedPlayers} onInfoOpen={onInfoOpen} showPracticeSquad={showPracticeSquad} />
                        ))}
                    </div>

                    <div className="roster-specialists">
                        <div style={{ display: 'flex', gap: 12 }}>
                            {SPECIALIST_IDS.map(id => (
                                <SpecialistCell key={id} id={id} slot={depthChart[id]?.[0] ?? null} masterPlayers={masterPlayers} draftedPlayers={draftedPlayers} onInfoOpen={onInfoOpen} />
                            ))}
                        </div>
                        <div style={{ flex: 1 }} />
                        {showNeeds && needs > 0 && <div className="roster-needs-label">REMAINING NEEDS: {needs}</div>}
                    </div>

                    {/* IR — bottom */}
                    {/* Free agency has no injured reserve. Its reserve pool is the
                        column beside the 53; anybody filed here by an older build
                        stays reachable. */}
                    {(showPracticeSquad || reserve.length > 0) && (
                        <IRDropZone reserve={reserve} masterPlayers={masterPlayers} draftedPlayers={draftedPlayers} onInfoOpen={onInfoOpen}
                            label={showPracticeSquad ? 'INJURY RESERVE' : 'RESERVE'} />
                    )}
                </div>

                <RosterSidebar cuts={cuts} onSign={onSignClick} signLabel={signButtonLabel} masterPlayers={masterPlayers} draftedPlayers={draftedPlayers} onInfoOpen={onInfoOpen} showPracticeSquad={showPracticeSquad} />
            </div>

            <DragOverlay dropAnimation={null}>
                {activeDragData?.kind === 'item' && activeDragData.slot ? (
                    <div className="rv-slot filled rv-drag-overlay">
                        <SlotCardContent {...slotMeta(activeDragData.slot, masterPlayers, draftedPlayers)} />
                    </div>
                ) : activeDragData?.kind === 'row' ? (
                    <div className="rv-pos-label rv-drag-overlay">{activeDragData.label}</div>
                ) : null}
            </DragOverlay>
        </DndContext>
    );
}
