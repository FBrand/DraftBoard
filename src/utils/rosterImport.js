/**
 * The confirmed rows of a roster or free agency file, made into a chart. This
 * is where their players are created; nothing before it writes.
 */
import { createRow, isPlayer } from './reviewRow';
import { beginBatch, createPlayer, endBatch, setFactsMany } from './playerRegistry';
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

export const reviewRosterRows = (rows, team) => rows.map(row => ({
    ...row,
    review: createRow('roster', {
        id: row.id, name: row.name, position: row.position, school: row.school, spot: row.spot,
        previousTeam: row.previousTeam,
        draftYear: row.draftYear || implied(row.arrival).draftYear || '',
        draftRound: row.draftRound || implied(row.arrival).draftRound || '',
    }, { team }),
}));

/** What confirming will do that the rows do not say. */
export function rosterNote(reviewed, layout) {
    const spots = [...(layout.offense ?? []), ...(layout.defense ?? [])].map(r => r.label)
        .concat('P', 'K', 'LS').map(s => s.toUpperCase());
    const lost = reviewed.filter(r => r.zone !== 'ir' && r.zone !== 'cut'
        && !spots.includes(String(r.review.fields.spot ?? '').toUpperCase())).length;
    return `It replaces the current depth chart.${lost ? ` ${lost} with no spot on this chart will go to Cuts.` : ''}`;
}

/**
 * @param {Array} rows from reviewRosterRows, every choice made
 * @param {object} layout positionConfig
 * @param {string|null} team the club they play for; null for candidates
 */
export function applyRosterRows(rows, layout, team) {
    const facts = [];
    beginBatch();
    const players = rows.map(row => {
        const f = row.review.fields;
        const id = isPlayer(row.review) ? row.review.choice : createPlayer({
            name: f.name, position: f.position, school: f.school, draftYear: f.draftYear,
        });
        const patch = { ...implied(row.arrival), ...(team ? { team } : {}) };
        Object.entries(FACTS).forEach(([field, fact]) => {
            const value = f[field] ?? row[field];
            if (value != null && value !== '') patch[fact] = value;
        });
        facts.push({ id, patch });
        return { spot: f.spot, slot: makeSlot(f.name, row.zone, row.arrival || null, id) };
    });
    endBatch();
    setFactsMany(facts);
    return placeRoster(layout, players);
}
