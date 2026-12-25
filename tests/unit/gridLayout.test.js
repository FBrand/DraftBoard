import { describe, it, expect } from 'vitest';
import { gridLayout, UNRANKED_ROUND } from '../../src/utils/grouping';

const player = (name, position, round, tier, drafted = false) => ({ name, position, round, tier, drafted });
const layout = (players, options) => gridLayout(players, { columnOrder: ['QB', 'CB'], isTaken: p => p.drafted, ...options });

const board = [
    player('Late', 'CB', 2, 1),
    player('Nobody', 'EDGE', null, null),
    player('Gone', 'QB', 1, 1, true),
    player('Next', 'CB.2', 1, 2),
];

describe('the board grid', () => {
    it('orders columns as asked, extras last, and rows by tier with unranked at the end', () => {
        const { positions, rows, rounds } = layout(board);
        expect(positions).toEqual(['QB', 'CB', 'EDGE']);
        expect(rows.map(r => r.round)).toEqual([1, 2, null]);
        expect(rounds).toEqual([
            { round: 1, start: 2, span: 1 },
            { round: 2, start: 3, span: 1 },
            { round: UNRANKED_ROUND, start: 4, span: 1 },
        ]);
    });

    it('collapses a tier that is all taken, except in focus view', () => {
        expect(layout(board).rows).toHaveLength(3);
        expect(layout(board, { isFocusMode: true }).rows).toHaveLength(4);
    });

    it('leaves taken players out only when asked', () => {
        expect(layout(board).visiblePlayers).toHaveLength(4);
        expect(layout(board, { showTaken: false }).visiblePlayers).toHaveLength(3);
    });

    it('names the best player left at each position', () => {
        const { bestAvailable } = layout(board);
        expect(bestAvailable.QB).toBeUndefined();
        expect(bestAvailable.CB.name).toBe('Late');
    });
});
