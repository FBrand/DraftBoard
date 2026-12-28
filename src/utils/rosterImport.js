/**
 * The confirmed rows of a roster or free agency file, made into a chart. This
 * is where their players are created; nothing before it writes.
 */
import { createRow, settleIds } from './reviewRow';
import { byId, loadRegistry, setFacts, setFactsMany } from './playerRegistry';
import { placeRoster } from './rosterList';
import { makeSlot } from './rosterState';
import { parseAcquisition } from './draftPhase';
import { draftYear as classYear } from './appSettings';

const FACTS = {
    previousTeam: 'previousTeam', draftYear: 'draftYear', draftRound: 'draftRound',
    matrixTotal: 'athleticMatrixTotal', matrixPosition: 'athleticMatrixPosition',
};

/** What the arrival says about how he entered the league: "24/1", "UDFA". */
const implied = arrival => (arrival ? parseAcquisition(`x:${arrival}`, classYear()).facts ?? {} : {});

export function reviewRosterRows(rows, team) {
    const players = loadRegistry();
    return rows.map(row => ({
        ...row,
        review: createRow('roster', {
            id: row.id, name: row.name, position: row.position, school: row.school, spot: row.spot,
            previousTeam: row.previousTeam,
            draftYear: row.draftYear || implied(row.arrival).draftYear || '',
            draftRound: row.draftRound || implied(row.arrival).draftRound || '',
        }, { team }, players),
    }));
}

/**
 * A parsed depth chart (pasted source, plug-in) as the rows of a file. Its names
 * carry how each arrived after a colon.
 */
export function rowsFromChart({ positionConfig, depthChart, reserve = [] }) {
    const rows = [];
    const add = (slot, spot, zone) => {
        if (!slot) return;
        const raw = typeof slot === 'string' ? slot : slot.name;
        const at = raw.lastIndexOf(':');
        rows.push({
            id: null, name: at > 0 ? raw.slice(0, at).trim() : raw, arrival: at > 0 ? raw.slice(at + 1).trim() : '',
            position: '', school: '', spot, zone: zone ?? slot.zone ?? '53',
            previousTeam: '', draftYear: '', draftRound: '',
        });
    };
    [...(positionConfig.offense ?? []), ...(positionConfig.defense ?? [])]
        .forEach(row => (depthChart[row.id] ?? []).forEach(slot => add(slot, row.label)));
    ['P', 'K', 'LS'].forEach(id => add(depthChart[id]?.[0], id));
    reserve.forEach(slot => add(slot, '', 'ir'));
    return rows;
}

/**
 * The club he came from, if this says one. The form offers the club he is at now,
 * and while nothing moves him that is not one he came from.
 */
const cameFrom = (id, previousTeam) => (previousTeam && previousTeam !== byId(id)?.team ? previousTeam : null);

/** What adding somebody to one's own chart records on the player. Never their club. */
export function recordSigning(id, { previousTeam, draftYear, draftRound }) {
    const from = cameFrom(id, previousTeam);
    setFacts(id, {
        ...(from ? { previousTeam: from } : {}),
        ...(draftYear ? { draftYear } : {}),
        ...(draftRound ? { draftRound, isUdfa: false } : {}),
    });
}

/** A line without a spot stands where his position is called. */
const spotOf = row => row.review.fields.spot || row.review.fields.position;

/** What confirming will do that the rows do not say. */
export function rosterNote(reviewed, layout) {
    const placed = placeRoster(layout, reviewed.map(r => ({ spot: spotOf(r), slot: { zone: r.zone } })));
    const lost = placed.cuts.length - reviewed.filter(r => r.zone === 'cut').length;
    return `It replaces the current depth chart.${lost ? ` ${lost} with no spot on this chart will go to Cuts.` : ''}`;
}

/**
 * @param {Array} rows from reviewRosterRows, every choice made
 * @param {object} layout positionConfig
 */
export function applyRosterRows(rows, layout) {
    const facts = [];
    const ids = settleIds(rows.map(r => r.review));
    const players = rows.map((row, i) => {
        const f = row.review.fields;
        const id = ids[i];
        const patch = { ...implied(row.arrival) };
        Object.entries(FACTS).forEach(([field, fact]) => {
            const value = f[field] ?? row[field];
            if (value != null && value !== '') patch[fact] = value;
        });
        if (!cameFrom(id, patch.previousTeam)) delete patch.previousTeam;
        facts.push({ id, patch });
        return { spot: spotOf(row), slot: makeSlot(f.name, row.zone, row.arrival || null, id) };
    });
    setFactsMany(facts);
    return placeRoster(layout, players);
}
