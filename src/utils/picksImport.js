/** A picks file's rows under review, and the confirmed ones made into picks. */
import { createRow, isPlayer } from './reviewRow';
import { beginBatch, createPlayer, endBatch, fillBlanks } from './playerRegistry';

export const reviewPickRows = (rows, year) => rows.map(row => ({
    ...row,
    review: createRow('draft', { id: row.playerId, name: row.name, position: row.position, school: row.school },
        { draftYear: year, team: row.team === '-' ? '' : row.team, pickNumber: row.pickNumber }),
}));

/** Creates the new players; every pick comes back with an id. */
export function picksFrom(reviewed) {
    beginBatch();
    const picks = reviewed.map(({ review, ...row }) => {
        const f = review.fields;
        const playerId = isPlayer(review) ? review.choice : createPlayer({
            name: f.name, position: f.position, school: f.school, draftYear: f.draftYear,
        });
        if (isPlayer(review)) fillBlanks(playerId, f);
        return { ...row, playerId, name: f.name, position: f.position ?? '', school: f.school ?? '' };
    });
    endBatch();
    return picks;
}
