import { describe, it, expect, beforeEach } from 'vitest';
import { seedApp } from './seedForTests';
import { repository } from '../../src/data/repository';
import { resolve, register, byId, merge, loadRegistry, setFacts, openRegistry } from '../../src/utils/playerRegistry';
import { writeEntries, readEntries } from '../../src/data/boardEntries';
import { addRemark, remarksFor, removeRemark, openEvaluations } from '../../src/utils/evaluations';
import { writeChart, readChart } from '../../src/data/depthChartStore';
import { listBoards } from '../../src/utils/boardRegistry';

beforeEach(async () => {
    globalThis.resetStorage();
    repository.invalidate();
    await seedApp();
    await openRegistry();
});

describe('adding a player', () => {
    it('gives him a record, and keeps a near-namesake apart', () => {
        const first = register({ name: 'Jon Sample', position: 'WR', school: 'Ohio State' });
        expect(byId(first)).toBeTruthy();
        expect(register({ name: 'Jon Sample', position: 'WR', school: 'Ohio State' })).toBe(first);
        expect(register({ name: 'Jon Sample', position: 'QB', school: 'Ohio State' })).not.toBe(first);
    });
});

describe('a merge', () => {
    it('shows placements, facts and remarks on the kept player', async () => {
        const keep = resolve({ name: 'Kept Man', position: 'OT', school: 'Miami' });
        const gone = resolve({ name: 'Kept Mann', position: 'IOL', school: 'Elsewhere' });
        setFacts(gone, { team: 'KC' });
        const boardId = listBoards()[0].id;
        writeEntries(boardId, [...readEntries(boardId), { playerId: gone, name: 'Kept Mann', position: 'IOL', round: 2, tier: 1 }]);
        writeChart('rosterState', 's1', {
            positionConfig: { offense: [{ id: 'LT', label: 'LT', slots53: 1 }], defense: [] },
            depthChart: { LT: [{ name: 'Kept Mann', zone: '53', playerId: gone }] }, reserve: [], cuts: [],
        });
        await openEvaluations([keep, gone]);
        addRemark('dan', gone, 'strength', 'anchors well', null);
        const count = loadRegistry().length;

        await merge(keep, gone);

        expect(loadRegistry().length).toBe(count - 1);
        expect(byId(gone).id).toBe(keep);
        expect(byId(keep).team).toBe('KC');
        expect(resolve({ name: 'Kept Mann', position: 'IOL' }, { create: false })).toBe(keep);
        expect(readEntries(boardId).find(e => e.playerId === keep)).toMatchObject({ round: 2 });
        expect(readChart('rosterState', 's1').depthChart.LT[0].playerId).toBe(keep);
        const remarks = remarksFor('dan', keep);
        expect(remarks.map(r => r.text)).toEqual(['anchors well']);

        removeRemark('dan', keep, remarks[0].id);
        await new Promise(r => setTimeout(r, 20));
        expect(remarksFor('dan', keep)).toEqual([]);
    });
});

describe('the season\'s pool', () => {
    it('drops a removed player and takes him back on restore', async () => {
        const { addProspect, deletePlayer, restorePlayer } = await import('../../src/utils/prospects');
        const { seasonCast } = await import('../../src/utils/seasonPlayers');
        const { currentSeason } = await import('../../src/utils/boardRegistry');
        const season = currentSeason().id;
        const id = addProspect({ name: 'Pool Member', position: 'QB', school: 'Test' });
        expect(seasonCast(season).map(p => p.id)).toContain(id);

        deletePlayer({ id, name: 'Pool Member', position: 'QB', school: 'Test' });
        expect(seasonCast(season).map(p => p.id)).not.toContain(id);

        restorePlayer({ name: 'Pool Member', position: 'QB', school: 'Test' });
        expect(seasonCast(season).map(p => p.id)).toContain(id);
    });
});

describe('a season started in the app', () => {
    it('is flagged, with whoever it carried over already marked', async () => {
        const { startSeason, currentSeason } = await import('../../src/utils/boardRegistry');
        const veteran = resolve({ name: 'Carried Veteran', position: 'LT', school: 'Test' });
        writeChart('rosterState', currentSeason().id, {
            positionConfig: { offense: [{ id: 'LT', label: 'LT', slots53: 1 }], defense: [] },
            depthChart: { LT: [{ name: 'Carried Veteran', zone: '53', playerId: veteran }] }, reserve: [], cuts: [],
        });
        await startSeason(2027);

        const season = currentSeason();
        expect(season.year).toBe(2027);
        expect(repository.get('seasons', season.id).m).toBe(true);
        // Loaded with the season, and not a prospect in it.
        expect(byId(veteran).usedIn).toContain(season.id);
        expect(byId(veteran).inPools ?? []).not.toContain(season.id);
    });
});
