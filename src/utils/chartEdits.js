/**
 * What can be done to a depth chart, as functions over
 * {positionConfig, depthChart, reserve, cuts}. The roster and free agency keep
 * the same shape and are edited by the same moves.
 */
import { makeSlot, clearInjuryArrival, resolvePosition, specialistSpot } from './rosterState';

const PHASES = ['offense', 'defense'];
export const IR = '__ir__';
export const CUT = '__cut__';

const rows = state => [...state.positionConfig.offense, ...state.positionConfig.defense];
const spots = (state, rowId, fallback) => Math.max(rows(state).find(r => r.id === rowId)?.slots53 ?? fallback, 1);

/**
 * Moves the slot at `src` to `dst`, swapping with whoever stood there. Every
 * branch carries the slot's arrival: a player rebuilt from his name alone came
 * back from the cut panel a plain veteran.
 */
export function movePlayer(state, src, dst) {
    if (src.posId === dst.posId && src.slotIdx === dst.slotIdx) return state;
    const next = { ...state, depthChart: { ...state.depthChart }, reserve: [...state.reserve], cuts: [...state.cuts] };
    const dc = next.depthChart;
    const displaced = (dst.posId !== IR && dst.posId !== CUT) ? (dc[dst.posId]?.[dst.slotIdx] ?? null) : null;

    if (src.posId === IR) next.reserve.splice(src.slotIdx, 1);
    else if (src.posId === CUT) next.cuts.splice(src.slotIdx, 1);
    else {
        dc[src.posId] = [...(dc[src.posId] ?? [])];
        dc[src.posId][src.slotIdx] = null;
    }

    if (dst.posId === IR) next.reserve.push(src.slot);
    else if (dst.posId === CUT) next.cuts.push(src.slot);
    else {
        dc[dst.posId] = [...(dc[dst.posId] ?? [])];
        // Leaving injured reserve is being activated: an "IR" arrival only ever
        // meant the file had nothing else to say. Any other is how he got here.
        const arrival = src.posId === IR ? clearInjuryArrival(src.slot.arrival) : (src.slot.arrival ?? null);
        dc[dst.posId][dst.slotIdx] = makeSlot(src.slot.name, dst.targetZone, arrival, src.slot.playerId ?? null);
    }

    if (displaced) {
        if (src.posId === IR) next.reserve.push(displaced);
        else if (src.posId === CUT) next.cuts.push(displaced);
        else {
            dc[src.posId][src.slotIdx] = makeSlot(
                displaced.name, src.slot?.zone ?? '53', displaced.arrival ?? null, displaced.playerId ?? null);
        }
    }
    return next;
}

export function moveRow(state, srcIdx, srcPhase, dstIdx, dstPhase) {
    if (Number.isNaN(srcIdx)) return state;
    const positionConfig = { ...state.positionConfig };
    const from = [...positionConfig[srcPhase]];
    const [moved] = from.splice(srcIdx, 1);
    const to = srcPhase === dstPhase ? from : [...positionConfig[dstPhase]];
    to.splice(dstIdx, 0, moved);
    positionConfig[srcPhase] = from;
    positionConfig[dstPhase] = to;
    return { ...state, positionConfig };
}

export function setSpots(state, rowId, slots53) {
    const positionConfig = { ...state.positionConfig };
    PHASES.forEach((phase) => {
        positionConfig[phase] = positionConfig[phase].map(r => (r.id === rowId ? { ...r, slots53 } : r));
    });
    return { ...state, positionConfig };
}

export function addRow(state, phase, label) {
    const id = `${phase[0].toUpperCase()}-${label}-${Date.now()}`;
    return {
        ...state,
        positionConfig: { ...state.positionConfig, [phase]: [...state.positionConfig[phase], { id, label, slots53: 2 }] },
    };
}

/** Adds the rows `other` has and this chart does not, matched by label. Nothing else changes. */
export function addRowsOf(state, other) {
    const positionConfig = { offense: [...state.positionConfig.offense], defense: [...state.positionConfig.defense] };
    const depthChart = { ...state.depthChart };
    PHASES.forEach((phase) => {
        (other.positionConfig[phase] ?? []).forEach((p) => {
            if (positionConfig[phase].some(x => x.label === p.label)) return;
            // The id the roster files use, so an export and import keeps it.
            const id = `${phase[0].toUpperCase()}-${p.label}-0`;
            positionConfig[phase].push({ id, label: p.label, slots53: p.slots53 });
            depthChart[id] = [];
        });
    });
    return { ...state, positionConfig, depthChart };
}

/**
 * Keeps each row's three parts apart: its 53-man spots by place, three
 * practice-squad places after them, and the reserve after those with no gaps.
 */
export function tidy(chart) {
    if (!chart?.depthChart || !chart?.positionConfig) return chart;
    const depthChart = { ...chart.depthChart };
    rows(chart).forEach((row) => {
        const slots = depthChart[row.id];
        if (!slots) return;
        const limit = Math.max(1, row.slots53);
        const out = [];
        for (let i = 0; i < limit; i += 1) out[i] = slots[i] || null;
        const squad = slots.slice(limit, limit + 3).filter(Boolean);
        for (let i = 0; i < 3; i += 1) out[limit + i] = squad[i] || null;
        slots.slice(limit + 3).filter(Boolean).forEach((slot, i) => { out[limit + 3 + i] = slot; });
        depthChart[row.id] = out;
    });
    return { ...chart, depthChart };
}

/** A kicker, punter or snapper with no row goes in his spot if it is free, else to the cut panel. */
function withoutRow(state, wanted, name, arrival, playerId) {
    const spot = specialistSpot(wanted);
    const holder = spot ? (state.depthChart[spot]?.[0] ?? null) : null;
    if (spot && !holder) {
        const depthChart = { ...state.depthChart, [spot]: [makeSlot(name, '53', arrival, playerId)] };
        return { state: { ...state, depthChart }, at: 'spot', spot };
    }
    const cuts = [...(state.cuts ?? []), makeSlot(name, 'cut', arrival, playerId)];
    return { state: { ...state, cuts }, at: 'cuts', spot, holder };
}

const put = (state, rowId, index, slot) => {
    const row = [...(state.depthChart[rowId] ?? [])];
    row[index] = slot;
    return { ...state, depthChart: { ...state.depthChart, [rowId]: row } };
};

/**
 * A signed player: the first free 53-man spot of his row, then the practice
 * squad, then the row's reserve.
 *
 * @param {{name, position, rosterRow?, arrival?, playerId}} player  `rosterRow`
 *   is where he stands, which the form asks for; `position` what he plays
 * @returns {{state, at: 'spot'|'cuts'|'53'|'ps'|'r', spot?, holder?, rowId?}}
 */
export function placeSigning(state, { name, position, rosterRow, arrival = null, playerId = null }) {
    const wanted = rosterRow || position;
    const rowId = resolvePosition(wanted, state.positionConfig, state.depthChart);
    if (!rowId) return withoutRow(state, wanted, name, arrival, playerId);
    const limit = spots(state, rowId, 2);
    const row = state.depthChart[rowId] ?? [];
    let index = 0;
    while (index < limit + 3 && row[index]) index += 1;
    const zone = index < limit ? '53' : index < limit + 3 ? 'ps' : 'r';
    if (zone === 'r') while (row[index]) index += 1;
    return { state: put(state, rowId, index, makeSlot(name, zone, arrival, playerId)), at: zone, rowId };
}

/** Why he is in the cut panel rather than in the chart; null where he is in it. */
export const cutNotice = (placed, name, position) => (placed.at !== 'cuts' ? null
    : `${name} is in the cut panel: ${placed.holder
        ? `${placed.holder.name ?? placed.holder} has the ${placed.spot} spot`
        : `no depth-chart row takes ${position}`}.`);

/** What to say about a signing: where he landed, or why he is in the cut panel. */
export function signedNotice(placed, name, position, positionConfig) {
    if (placed.at === 'spot') return { message: `Signed ${name} — ${placed.spot}.`, tone: 'success' };
    if (placed.at === 'cuts') return { message: cutNotice(placed, name, position), tone: 'info' };
    const chip = [...positionConfig.offense, ...positionConfig.defense].find(p => p.id === placed.rowId);
    const where = { 53: '53-man', ps: 'practice squad', r: 'reserve' }[placed.at];
    return { message: `Signed ${name} — ${chip?.label ?? position}, ${where}.`, tone: 'success' };
}

/** A candidate: a free spot of the row he would stand in, which past the 53 is its reserve. */
export function placeCandidate(state, { name, position, rosterRow, playerId = null }) {
    const wanted = rosterRow || position;
    const rowId = resolvePosition(wanted, state.positionConfig, state.depthChart);
    if (!rowId) return withoutRow(state, wanted, name, null, playerId);
    const row = state.depthChart[rowId] ?? [];
    let index = row.findIndex(s => !s);
    if (index === -1) index = row.length;
    const zone = index < spots(state, rowId, 2) ? '53' : 'r';
    return { state: put(state, rowId, index, makeSlot(name, zone, null, playerId)), at: zone, rowId };
}
