import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { syncFromStages } from '../../src/utils/rosterSync';
import { deserializeDraftState } from '../../src/utils/sessionSerializer';

/** SPEC §2: sync brings in your picks and your UDFA signings, not the league's. */
describe('sync with a whole league\x27s draft', () => {
    const { draftedPlayers } = deserializeDraftState(readFileSync('seed-data/DraftBoard_Picks.csv', 'utf8'));
    const league = draftedPlayers.map(p => ({ ...p, draftedByUs: p.team === 'KC' }));
    const empty = { positionConfig: { offense: [], defense: [] }, depthChart: { P: [], K: [], LS: [] }, reserve: [], cuts: [] };

    it('takes nobody another team signed', () => {
        expect(league.filter(p => p.pickNumber === 'UDFA' && !p.draftedByUs).length).toBeGreaterThan(300);
        const { next } = syncFromStages({ state: empty, draftedPlayers: league });
        const arrived = [...next.cuts, ...Object.values(next.depthChart).flat()].filter(Boolean).map(s => s.name);
        const ours = new Set(league.filter(p => p.draftedByUs).map(p => p.name));
        expect(arrived.length).toBeGreaterThan(0);
        expect(arrived.filter(name => !ours.has(name))).toEqual([]);
    });
});
