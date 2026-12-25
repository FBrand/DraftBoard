/** A picks file's rows under review, and the confirmed ones made into picks. */
import { createRow, settleIds } from './reviewRow';
import { loadRegistry } from './playerRegistry';

export function reviewPickRows(rows, year) {
    const players = loadRegistry();
    return rows.map(row => ({
        ...row,
        review: createRow('picks', { id: row.playerId, name: row.name, position: row.position, school: row.school },
            { draftYear: year, team: row.team === '-' ? '' : row.team, pickNumber: row.pickNumber }, players),
    }));
}

/** Creates the new players; every pick comes back with an id. */
export function picksFrom(reviewed) {
    const ids = settleIds(reviewed.map(r => r.review));
    return reviewed.map(({ review, ...row }, i) => {
        const f = review.fields;
        return { ...row, playerId: ids[i], name: f.name, position: f.position ?? '', school: f.school ?? '' };
    });
}
