import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { repository } from '../../src/data/repository';
import { device } from '../../src/data/device';
import { restorePlan } from '../../src/utils/restore';

let real;
beforeAll(() => {
    real = { isExpert: repository.adapter.isExpert, commit: repository.adapter.commit };
    repository.adapter.isExpert = () => true;
});
afterAll(() => Object.assign(repository.adapter, real));

const me = () => repository.identity();
beforeEach(async () => {
    globalThis.resetStorage();
    repository.adapter.readFailed = undefined;
    repository.invalidate();
    await repository.set('authors', me(), { n: 'Me', e: 'a@x' });
    await repository.set('admins', 'a@x', { addedBy: 'x' });
});

const file = (data, more = {}) => ({ format: 'draftboard-session', version: 2, exportedAt: '2026-01-01T00:00:00.000Z', owner: { id: me() }, data, ...more });
const places = async parsed => Object.fromEntries((await restorePlan(parsed)).map(p => [p.key, p]));

describe('what a restore offers', () => {
    it('offers nothing of a collection the database could not be read for', async () => {
        repository.adapter.readFailed = path => path === 'players';
        const offered = await places(file({ players: { p_1: { n: 'One' } } }));
        expect(offered['players:missing']).toMatchObject({ on: false, blocked: 'could not be read from the database' });
    });

    it('ticks what is missing and not what is there otherwise, and keeps a player in his later seasons', async () => {
        await repository.set('players', 'p_1', { n: 'Now', z: ['s_2'], i: ['s_2'] });
        const offered = await places(file({ players: { p_1: { n: 'Then', z: ['s_1'] }, p_2: { n: 'Two' } } }));

        expect([offered['players:missing'].count, offered['players:missing'].on]).toEqual([1, true]);
        expect([offered['players:different'].count, offered['players:different'].on]).toEqual([1, false]);
        await offered['players:different'].apply();
        expect(repository.get('players', 'p_1')).toEqual({ n: 'Then', z: ['s_2', 's_1'], i: ['s_2'] });
    });

    it('finds what is still stored under something deleted, and does not call it missing', async () => {
        // The player is gone; what was written about him is not.
        await repository.set('evaluations/p_1/remarks', me(), { s_1: { s: [{ t: 'new' }] } });
        repository.invalidate();
        const offered = await places(file({
            players: { p_1: { n: 'One' } },
            'evaluations/p_1/remarks': { [me()]: { s_1: { s: [{ t: 'old' }] } } },
        }));
        expect(offered['remarks:missing']).toBeUndefined();
        expect(offered['remarks:different']).toMatchObject({ count: 1, on: false });
    });

    it('lists their own draft and settings apart, ticked only where the browser has none', async () => {
        const parsed = file({}, { drafts: { s_1: { on: true } }, settings: { session_team_v1: 'KC' } });
        expect((await places(parsed))['browser:missing']).toMatchObject({ on: true, count: 2 });

        await device.put('draft', 's_1', '', { on: false });
        const there = await places(parsed);
        expect(there['browser:different']).toMatchObject({ on: false });
        expect(device.get('draft', 's_1', '')).toEqual({ on: false });

        expect(await places({ ...parsed, owner: { id: 'somebody' } })).toEqual({});
    });

    const myChart = () => ({ [`seasons/s_1/charts/rosterState/scopes/${me()}/rows`]: { 'O-QB-0': { l: 'QB' } } });

    it('does not restore a chart where it cannot read who may see it', async () => {
        repository.adapter.readFailed = path => path === 'seasons/s_1/chart_access';
        const offered = await places(file(myChart()));
        expect(offered[`s_1/rosterState/${me()}:missing`]).toMatchObject({ on: false, blocked: 'could not be read from the database' });
    });

    it('says who will see a chart the file is silent about, and does not tick it', async () => {
        const offered = await places(file(myChart()));
        expect(offered[`s_1/rosterState/${me()}:missing`]).toMatchObject({ on: false, label: 'Your roster s_1, visible to experts' });
    });

    it('forgets a board it could not create', async () => {
        repository.adapter.commit = async (path, ...rest) => {
            if (path === 'boards') throw Object.assign(new Error('no'), { code: 'permission-denied' });
            return real.commit.call(repository.adapter, path, ...rest);
        };
        const offered = await places(file({ boards: { b_1: { g: 'dan', l: 'Dan', a: 'a_dan', o: null, s: 's_1' } } }));
        await expect(offered['boards/b_1/entries:missing'].apply()).rejects.toThrow(/did not take it/);
        expect(JSON.parse(localStorage.getItem('restore_held_v1'))).toEqual([]);
        repository.adapter.commit = real.commit;
    });
});
