import { describe, it, expect } from 'vitest';
import { syncFromStages, describeSync } from '../../src/utils/rosterSync';

const line = ['LT', 'LG', 'C', 'RG', 'RT'];
const chart = filled => ({
    positionConfig: { offense: line.map(l => ({ id: l, label: l, slots53: 2 })), defense: [] },
    depthChart: Object.fromEntries(line.map(l => [l, filled[l] ?? []])), reserve: [], cuts: [],
});
const man = name => ({ name });
const tackle = { name: 'New Tackle', position: 'OT', playerId: 'p_new', draftedByUs: true, pickNumber: 40 };
const sync = filled => syncFromStages({ state: chart(filled), draftedPlayers: [tackle] });
const full = () => [man('a'), man('b')];

describe('which row the sync uses', () => {
    it('is a free 53 slot in his own row, however many reserves are behind it', () => {
        // LT holds more men in all, but has the free 53 slot.
        const { next } = sync({ LT: [man('a'), null, null, null, null, man('r1'), man('r2')], RT: full() });
        expect(next.depthChart.LT[1].name).toBe('New Tackle');
    });

    it('is a compatible row once his own are full, and the notice says so', () => {
        const out = sync({ LT: full(), RT: full(), RG: [man('a')] });
        expect(out.next.depthChart.LG[0].name).toBe('New Tackle');
        expect(describeSync(out).message).toContain('New Tackle at LG');
    });

    it('is none when those are full too', () => {
        const out = sync(Object.fromEntries(line.map(l => [l, full()])));
        expect(out.placed).toBe(0);
        expect(out.rowFull).toBe(1);
    });
});
