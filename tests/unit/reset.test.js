import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { seedApp } from './seedForTests';
import { repository } from '../../src/data/repository';
import { resettable, resetStages, resetShown } from '../../src/utils/reset';
import { createBoard, listBoards, boardById } from '../../src/utils/boardRegistry';
import { viewedSeason } from '../../src/utils/seasons';
import { openDepthCharts, setChartVisibility, readChart, writeChart, hasOwnChart, accessPath, OFFICIAL } from '../../src/data/depthChartStore';
import { openOwnDraft, readOwnDraft, writeOwnDraft } from '../../src/data/ownDraft';
import { makeSlot } from '../../src/utils/rosterState';

/** Putting one's own work back, a stage at a time; official work is never touched. */
const me = 'a_me';
const expert = () => {
    vi.spyOn(repository, 'isExpert').mockReturnValue(true);
    vi.spyOn(repository, 'identity').mockReturnValue(me);
};
let season;
const chart = name => ({
    positionConfig: { offense: [{ id: 'QB', label: 'QB', slots53: 1 }], defense: [] },
    depthChart: { QB: [makeSlot(name)] }, reserve: [makeSlot('Hurt')], cuts: [makeSlot('Cut')],
});
const qbs = (stage, scope) => readChart(stage, season, scope)?.depthChart.QB?.map(s => s?.name ?? null) ?? null;
const pick = (playerId, pickNumber, draftedByUs = false) => ({ playerId, name: playerId, pickNumber, draftedByUs, drafted: true, team: 'KC' });

beforeEach(async () => {
    globalThis.resetStorage();
    repository.invalidate();
    await seedApp();
    season = viewedSeason().id;
    await openDepthCharts(season);
});
afterEach(() => vi.restoreAllMocks());

describe.each([['a visitor', () => {}], ['an expert', expert]])('%s', (_, become) => {
    beforeEach(async () => {
        become();
        await repository.ready('authors');
        if (!repository.get('authors', repository.identity())) await repository.set('authors', repository.identity(), { n: 'Me' });
        for (const stage of ['fa_state_v1', 'rosterState']) {
            await writeChart(stage, season, chart('Mine'));
            await writeChart(stage, season, chart('Show'), OFFICIAL);
        }
        await openOwnDraft(season);
        await writeOwnDraft(season, { on: true, draftedPlayers: [pick('p_1', 1, true), pick('p_u', 'UDFA')], ourPicksLeft: [9], currentPick: 2 });
    });

    it('takes free agency back to official, and keeps who may see theirs', async () => {
        setChartVisibility('fa_state_v1', season, 'private');
        await resetStages(season, ['fa']);

        expect(hasOwnChart('fa_state_v1', season)).toBe(false);
        expect(qbs('fa_state_v1', OFFICIAL)).toEqual(['Show']);
        expect(repository.get(accessPath(season), `fa_state_v1_${repository.identity()}`)).toMatchObject({ v: 'private' });
        expect(qbs('rosterState')).toEqual(['Mine']);
    });

    it('empties their roster and keeps its rows', async () => {
        await resetStages(season, ['roster']);
        const mine = readChart('rosterState', season);

        expect(mine.positionConfig.offense.map(r => r.id)).toEqual(['QB']);
        expect([...Object.values(mine.depthChart).flat(), ...mine.reserve, ...mine.cuts].filter(Boolean)).toEqual([]);
        expect(qbs('rosterState', OFFICIAL)).toEqual(['Show']);
    });

    it('resets the draft picks and the signings each by itself', async () => {
        await resetStages(season, ['draft']);
        expect(readOwnDraft(season)).toMatchObject({ on: true, currentPick: 1, ourPicksLeft: [1, 9] });
        expect(readOwnDraft(season).draftedPlayers.map(p => p.playerId)).toEqual(['p_u']);

        await resetStages(season, ['udfa']);
        expect(readOwnDraft(season).draftedPlayers).toEqual([]);
    });

    it('replaces their boards by one empty one, seen by whom the first was', async () => {
        const rows = [{ playerId: 'p_1', position: 'QB', round: 1 }];
        const published = listBoards().map(b => b.id);
        const first = await createBoard({ label: 'One', authorId: repository.identity(), visibility: 'private', entries: rows });
        const second = await createBoard({ label: 'Two', authorId: repository.identity(), entries: rows });
        await resetStages(season, ['scouting']);
        const left = listBoards().filter(b => !published.includes(b.id));

        expect(left).toHaveLength(1);
        expect([first.id, second.id]).not.toContain(left[0].id);
        expect(left[0].authorId).toBe(repository.identity());
        if (repository.isExpert()) expect(left[0].visibility).toBe('private');
        await repository.ready(`boards/${left[0].id}/entries`);
        expect(repository.docs(`boards/${left[0].id}/entries`)).toEqual({});
        expect(published.every(id => boardById(id))).toBe(true);
    });

    it('says what there is to reset', async () => {
        expect(await resettable(season)).toEqual({ fa: true, roster: true, draft: true, udfa: true, scouting: false });
        await resetStages(season, ['fa', 'draft', 'udfa']);
        expect(await resettable(season)).toEqual({ fa: false, roster: true, draft: false, udfa: false, scouting: false });
    });
});

describe('an expert\x27s reset', () => {
    it('clears nothing where the database does not answer', async () => {
        expert();
        await repository.ready('authors');
        await repository.set('authors', me, { n: 'Me' });
        await writeChart('fa_state_v1', season, chart('Mine'));
        vi.spyOn(repository, 'commitNow').mockRejectedValue(Object.assign(new Error('x'), { code: 'unavailable' }));

        await expect(resetStages(season, ['fa'])).rejects.toThrow(/Nothing was changed/);
        expect(qbs('fa_state_v1')).toEqual(['Mine']);
    });
});

describe('a reset that breaks off', () => {
    beforeEach(async () => {
        await repository.ready('authors');
        if (!repository.get('authors', repository.identity())) await repository.set('authors', repository.identity(), { n: 'Me' });
        await writeChart('fa_state_v1', season, chart('Mine'));
        await createBoard({ label: 'One', authorId: repository.identity() });
    });

    it('says which stages were done and which were not, and why', async () => {
        const set = repository.commitMany.bind(repository);
        vi.spyOn(repository, 'commitMany').mockImplementation((items, opts) => (items.some(i => i.collection === 'boards')
            ? Promise.reject(new Error('The database did not allow it.')) : set(items, opts)));

        expect(await resetStages(season, ['fa', 'scouting']))
            .toEqual({ done: ['fa'], failed: [{ stage: 'scouting', why: 'The database did not allow it.' }] });
        expect(hasOwnChart('fa_state_v1', season)).toBe(false);
    });

    it('keeps the boards where the empty one cannot be made', async () => {
        const before = listBoards().map(b => b.id);
        vi.spyOn(repository, 'commitMany').mockRejectedValue(new Error('No.'));
        await resetStages(season, ['scouting']);

        expect(listBoards().map(b => b.id)).toEqual(before);
    });
});

describe('a draft reset on the screen', () => {
    it('is not done where the database does not answer an expert', async () => {
        expert();
        vi.spyOn(repository, 'commitNow').mockRejectedValue(Object.assign(new Error('x'), { code: 'unavailable' }));
        const act = vi.fn();

        await expect(resetShown(act)).rejects.toThrow(/Nothing was changed/);
        expect(act).not.toHaveBeenCalled();
    });

    it('is done for a visitor, whose draft is in the browser', async () => {
        const act = vi.fn();
        await resetShown(act);
        expect(act).toHaveBeenCalledOnce();
    });
});
