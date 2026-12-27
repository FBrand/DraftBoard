/** Who is in a season, and what leaving one writes, against the real rules. */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { PROJECT, as, clear, seed, start, stop, stored, stubStorage } from './person';

// Node has no IndexedDB.
vi.mock('../../src/data/device', async () => {
    const { createDeviceStore } = await import('../../src/data/deviceStore');
    const { memoryBacking } = await import('../support/memoryBacking');
    return { device: (globalThis.__device ??= createDeviceStore(memoryBacking)) };
});
vi.mock('../../src/data/firebaseApp', () => ({ connect: async () => ({ firestore: globalThis.__db }) }));
vi.mock('../../src/utils/auth', () => ({ startAuth: async () => {} }));
stubStorage();

const chart = who => `seasons/s_2/charts/rosterState/scopes/${who}/rows`;
const row = { order: 0, l: 'TE', s: [{ n: 'Kelce' }] };
const list = async season => stored(`seasons/${season}/members`, 'all');
const inSeason2 = () => seed({
    'seasons/s_2': { y: 2027, t: 'open' },
    'authors/boss': { n: 'Boss', e: 'boss@example.com', w: 's_2' },
    'authors/dan': { n: 'Dan', e: 'dan@example.com', w: 's_2' },
    'seasons/s_2/members/all': { boss: true, dan: true },
    [`${chart('official')}/te`]: row,
    [`${chart('dan')}/te`]: row,
});

/** A page as this person has it open. */
const page = async (uid) => {
    const app = await as(uid);
    Object.assign(app, await import('../../src/utils/seasons'), await import('../../src/utils/seasonChange'));
    await Promise.all([app.openBoards(), app.openDraft()]);
    await app.openDepthCharts('s_2');
    return app;
};

beforeAll(() => start('demo-members'));
afterAll(stop);
beforeEach(async () => { await clear(); await seed(PROJECT); });

describe('leaving a season, two experts', () => {
    it('keeps it for the one still there, and hides it with the last', async () => {
        await inSeason2();
        let app = await page('dan');
        expect(await app.scrapSeason()).toMatchObject({ ok: true, scrapped: false });
        expect((await stored('seasons', 's_2')).t).toBe('open');
        expect((await stored('authors', 'dan')).w).toBe('s_1');
        expect(await list('s_2')).toEqual({ boss: true, dan: false });
        expect(await list('s_1')).toEqual({ dan: true });
        expect(await stored(chart('official'), 'te')).not.toBeNull();
        expect(await stored(chart('dan'), 'te')).toBeNull();
        expect(app.repository.refusedWrites()).toEqual([]);

        app = await page('boss');
        expect(await app.scrapSeason()).toMatchObject({ ok: true, scrapped: true });
        expect((await stored('seasons', 's_2')).t).toBe('scrapped');
        expect(await list('s_2')).toEqual({ boss: false, dan: false });
        expect(await stored(chart('official'), 'te')).toBeNull();
    });

    it('hides it for a last one out who is no admin', async () => {
        await inSeason2();
        await seed({ 'seasons/s_2/members/all': { boss: false, dan: true }, 'authors/boss': PROJECT['authors/boss'] });
        const app = await page('dan');
        expect(await app.scrapSeason()).toMatchObject({ ok: true, scrapped: true });
        expect((await stored('seasons', 's_2')).t).toBe('scrapped');
        expect(await stored(chart('official'), 'te')).toBeNull();
        expect(await stored(chart('dan'), 'te')).toBeNull();
        expect(app.repository.refusedWrites()).toEqual([]);
    });

    it('deletes nothing where the rules refuse the hide', async () => {
        await inSeason2();
        await seed({
            'authors/boss': { n: 'Boss', e: 'boss@example.com', w: 's_1' },
            'seasons/s_2/members/all': { boss: true, dan: true },
        });
        const app = await page('dan');
        // An admin moves the show here while the page is open: no longer Dan's to hide.
        await seed({ 'settings/show': { s: 's_2', f: 's_1', by: 'boss', at: 'x' } });

        const out = await app.scrapSeason();
        expect(out).toMatchObject({ ok: false, reason: 'not-hidden' });
        expect(out.message).toMatch(/did not allow it\. .* In this season: Boss\.$/);
        expect((await stored('seasons', 's_2')).t).toBe('open');
        expect((await stored('authors', 'dan')).w).toBe('s_2');
        expect(await list('s_2')).toEqual({ boss: true, dan: true });
        expect(await list('s_1')).toBeNull();
        expect(await stored(chart('official'), 'te')).not.toBeNull();
        expect(await stored(chart('dan'), 'te')).not.toBeNull();
    });
});

describe('the list', () => {
    it('gains an expert found working without being on it, once', async () => {
        let app = await page('dan');
        await app.joinSeasonList();
        expect(await list('s_1')).toEqual({ dan: true });
        app = await page('boss');
        await app.joinSeasonList();
        expect(await list('s_1')).toEqual({ dan: true, boss: true });
    });

    it('has a removed expert as gone everywhere', async () => {
        await seed({
            'seasons/s_2': { y: 2027, t: 'open' },
            'seasons/s_1/members/all': { boss: true, dan: true },
            'seasons/s_2/members/all': { dan: true },
        });
        const app = await page('boss');
        await app.revokePerson('dan@example.com', 'dan');
        expect(await stored('email2author', 'dan@example.com')).toBeNull();
        expect(await list('s_1')).toEqual({ boss: true, dan: false });
        expect(await list('s_2')).toEqual({ dan: false });
    });
});
