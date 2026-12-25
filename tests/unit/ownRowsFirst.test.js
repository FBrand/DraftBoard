import { describe, it, expect } from 'vitest';
import { resolvePosition } from '../../src/utils/rosterState';

const rows = labels => ({ offense: labels.map(l => ({ id: l, label: l, slots53: 2 })), defense: [] });
const holding = counts => Object.fromEntries(Object.entries(counts).map(([row, n]) => [row, Array(n).fill({ name: 'x' })]));

describe('which row a position goes to', () => {
    const line = rows(['LT', 'LG', 'C', 'RG', 'RT']);

    it('is his own, the emptier of them, however empty a neighbour\'s is', () => {
        expect(resolvePosition('OT', line, holding({ LT: 3, RT: 2, RG: 0 }))).toBe('RT');
        expect(resolvePosition('OT', line, holding({ LT: 1, RT: 4 }))).toBe('LT');
        expect(resolvePosition('C', line, holding({ C: 5 }))).toBe('C');
    });

    it('is a compatible one only where the chart has none of his', () => {
        expect(resolvePosition('OT', rows(['LG', 'RG']), holding({ LG: 2, RG: 1 }))).toBe('RG');
        expect(resolvePosition('QB', line, {})).toBeNull();
    });
});
