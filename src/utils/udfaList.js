/** The signed-UDFA file, and its confirmed rows made into signings. */
import { csvField } from './csvUtils';
import { parseNamedRows } from './boardCsv';
import { createRow, settleIds } from './reviewRow';
import { loadRegistry } from './playerRegistry';
import { draftYear as classYear, getSessionTeam } from './appSettings';

export const UDFA_COLUMNS = ['id', 'name', 'position', 'school', 'team'];

export function formatUdfaList(signed) {
    const lines = signed.map(p => [p.playerId ?? p.id, p.name, p.position, p.school, p.team]
        .map(v => csvField(v ?? '')).join(','));
    return `${[UDFA_COLUMNS.join(','), ...lines].join('\n')}\n`;
}

export const parseUdfaList = text => parseNamedRows(text, UDFA_COLUMNS);

/** `ours`: the team of the draft they are signed in. */
export function reviewUdfaRows(rows, ours = getSessionTeam()) {
    const players = loadRegistry();
    return rows.map(row => ({
        ...row,
        review: createRow('udfa', {
            id: row.id || null, name: row.name, position: (row.position ?? '').toUpperCase(), school: row.school ?? '',
            // An empty team means no club yet; a file without the column means ours.
            team: row.team ?? ours,
        }, { draftYear: classYear() }, players),
    }));
}

/** Creates the new players and returns what `signUndrafted` takes. */
export function signingsFrom(reviewed) {
    const ids = settleIds(reviewed.map(r => r.review));
    return reviewed.map(({ review }, i) => {
        const f = review.fields;
        return {
            id: ids[i], name: f.name, position: f.position ?? '', school: f.school ?? '',
            team: String(f.team ?? '').trim().toUpperCase(),
            arrival: 'UDFA', overallRank: 999, round: null, tier: null, isUnranked: true,
        };
    });
}
