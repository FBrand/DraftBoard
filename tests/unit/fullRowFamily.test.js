import { describe, it, expect } from 'vitest';
import { syncFromStages } from '../../src/utils/rosterSync';
import { makeSlot } from '../../src/utils/rosterState';

const row = (id, label, slots53 = 1) => ({ id, label, slots53 });
const defense = [
    row('lde', 'LDE'), row('1t', 'DT.1T'), row('3t', 'DT.3T'),
    row('will', 'LB.W'), row('mike', 'LB.M'), row('sam', 'LB.S'),
];
const sync = (taken, position) => syncFromStages({
    state: {
        positionConfig: { offense: [], defense },
        depthChart: Object.fromEntries(taken.map(id => [id, [makeSlot(`Held ${id}`)]])),
        reserve: [],
        cuts: [],
    },
    draftedPlayers: [{ name: 'New Man', position, draftedByUs: true, pickNumber: 21 }],
});
const where = out => Object.entries(out.next.depthChart).find(([, s]) => s.some(x => x?.name === 'New Man'))?.[0];

describe('a full row: any free compatible slot', () => {
    it('a nose tackle takes the other tackle row before an end', () => {
        expect(where(sync(['1t'], 'NT'))).toBe('3t');
        expect(where(sync(['1t', '3t'], 'NT'))).toBe('lde');
    });

    it('an inside linebacker takes an outside linebacker row before an end', () => {
        expect(['will', 'sam']).toContain(where(sync(['mike'], 'ILB')));
        expect(where(sync(['mike', 'will', 'sam'], 'ILB'))).toBe('lde');
    });
});
