/** What the parts of the player card share. */
import { currentSeason } from '../../utils/seasons';

// derived: read off the board's ordering (boardRanking.js), not stored — so
// they're shown from the player, and Total Rank is the only one you can type
// into (typing it moves the player, which re-derives both).
export const NUMBER_FIELDS = [
    { key: 'personalRank', label: 'Total Rank', derived: 'overallRank', editable: true },
    { key: 'positionRank', label: 'Position Rank', derived: 'positionRank' },
    { key: 'athleticMatrixTotal', label: 'Athletic Matrix (Total)', editable: true },
    { key: 'athleticMatrixPosition', label: 'Athletic Matrix (Pos)', editable: true },
];

export const LIST_FIELDS = [
    { kind: 'strength', label: 'Strengths', symbol: '+', cls: 'strength' },
    { kind: 'weakness', label: 'Weaknesses', symbol: '−', cls: 'weakness' },
    { kind: 'note', label: 'Notes', symbol: '•', cls: 'note' },
];

/** A remark freezes with its season: only this season's can still be removed. */
export const open = r => !r.seasonId || r.seasonId === currentSeason()?.id;
