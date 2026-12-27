import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { disk } from '../support/memoryBacking';

/**
 * A shared store as somebody sees it who is not signed in, with their own work
 * over it: what the Reviewer found in the first version of a visitor's season.
 */
const fake = vi.hoisted(() => ({ db: {}, expert: false, who: 'viewer' }));
vi.mock('../../src/data/backend', async () => {
    const { createLayeredAdapter } = await import('../../src/data/layeredAdapter');
    const { viewerLayer } = await import('../../src/data/viewerLayer');
    const put = async (items) => items.forEach(({ path, id, doc, merge }) => {
        fake.db[path] = { ...fake.db[path] };
        if (doc === null) delete fake.db[path][id];
        else fake.db[path][id] = merge ? { ...fake.db[path][id], ...doc } : doc;
    });
    const remote = {
        signIn: true,
        async load(p) { return structuredClone(fake.db[p] ?? {}); },
        set: (path, id, doc) => put([{ path, id, doc }]),
        remove: (path, id) => put([{ path, id, doc: null }]),
        commit: (path, changes) => put(changes.map(c => ({ path, ...c }))),
        commitMany: put,
        identity: () => fake.who,
        isExpert: () => fake.expert,
        newAuthorId: () => fake.who,
        watch: (p, on) => { queueMicrotask(() => on(structuredClone(fake.db[p] ?? {}))); return () => {}; },
    };
    return {
        BACKENDS: ['firebase'], backendName: () => 'firebase',
        createAdapter: () => createLayeredAdapter(remote, { canWrite: () => fake.expert, layer: viewerLayer }),
    };
});

const tick = () => new Promise(done => setTimeout(done, 30));

/** A fresh page on what the database and the browser now hold. */
async function boot() {
    vi.resetModules();
    const app = {};
    for (const module of [
        '../../src/data/repository', '../../src/utils/boardRegistry', '../../src/utils/playerRegistry',
        '../../src/utils/seasonChange', '../../src/utils/seasons', '../../src/data/depthChartStore',
        '../../src/data/boardEntries', '../../src/utils/seasonPlayers', '../../src/utils/scoutingState',
        '../../src/utils/seasonInit', '../../src/utils/permissions',
    ]) Object.assign(app, await import(module));
    await app.repository.start();
    await app.openBoards();
    await app.openRegistry();
    const season = app.viewedSeason()?.id;
    await app.openDepthCharts(season);
    await app.openSetup(season);
    await tick();
    return app;
}

const layer = () => {
    const out = {};
    disk.data.forEach(({ key: [area, collection, id], doc }) => { if (area === 'mine') (out[collection] ??= {})[id] = doc; });
    return out;
};
const experts2027 = () => {
    fake.db.seasons.s_2027 = { y: 2027, t: 'open', m: true, c: 'x' };
    fake.db.settings.show = { ...fake.db.settings.show, s: 's_2027' };
};
const BOARD = 'b_consensus_s_2027';
const officialBoard = label => ({ g: 'consensus', l: label, a: null, o: null, s: 's_2027', r: 0 });

beforeEach(async () => {
    // The page of the test before is still writing.
    await tick();
    globalThis.resetStorage();
    fake.expert = false;
    fake.who = 'viewer';
    fake.db = JSON.parse(readFileSync('public/seed-snapshot.json', 'utf8')).collections;
});

describe('a visitor\x27s season, and the experts\x27', () => {
    it('leaves a removed year marked when an expert starts it again', async () => {
        fake.expert = true;
        fake.who = 'ex';
        fake.db.authors.ex = { n: 'Ex', e: 'ex@x' };
        fake.db.seasons.s_2027 = { y: 2027, t: 'scrapped', m: true, c: 'x' };
        const app = await boot();
        await app.startSeason(2027);
        await tick();

        expect(fake.db.seasons.s_2027).toMatchObject({ t: 'open', m: true });
    });

    it('counts no year the experts removed: theirs there stays, and there is one of it', async () => {
        fake.db.seasons.s_2027 = { y: 2027, t: 'scrapped', m: true, c: 'x' };
        let app = await boot();
        await app.startSeason(2027);
        await tick();
        const of2027 = () => app.listSeasons().filter(s => s.year === 2027);
        expect(of2027().map(s => !!s.madeHere)).toEqual([true]);

        // The experts start it again, and remove it again.
        experts2027();
        app = await boot();
        expect(of2027().map(s => !!s.madeHere)).toEqual([false]);
        fake.db.seasons.s_2027 = { ...fake.db.seasons.s_2027, t: 'scrapped' };
        fake.db.settings.show = { ...fake.db.settings.show, s: 's_2026' };
        app = await boot();
        expect(of2027().map(s => !!s.madeHere)).toEqual([true]);
    });

    it('moves with the show again after rolling back to it', async () => {
        let app = await boot();
        await app.startSeason(2027);
        await tick();
        await app.scrapSeason();
        await tick();
        experts2027();
        localStorage.removeItem('viewed_season_v1');
        app = await boot();

        expect(app.workingSeason().id).toBe('s_2027');
    });

    it('keeps hearing of the board\x27s new name after editing it past the merge', async () => {
        let app = await boot();
        await app.startSeason(2027);
        await tick();
        experts2027();
        fake.db.boards[BOARD] = officialBoard('Official');
        app = await boot();
        await app.openBoardEntries([BOARD]);
        const player = app.loadRegistry().find(p => p.inPools?.length);
        await app.writeEntries(BOARD, [{ ...app.makeEntry(player.name, player.position, player.school, player.id), tag: 'like' }]);
        await tick();
        fake.db.boards[BOARD] = officialBoard('Renamed by an expert');
        app = await boot();

        expect(app.boardById(BOARD).label).toBe('Renamed by an expert');
    });

    it('takes a published board out of the list once it is made private, edited or not', async () => {
        let app = await boot();
        const dan = app.listBoards().find(b => b.slug === 'dan');
        fake.db.boards[dan.id] = { ...fake.db.boards[dan.id], o: 'dan-uid', v: 'public' };
        app = await boot();
        await app.openBoardEntries([dan.id]);
        const held = app.loadState(dan.id);
        held.entries[0] = { ...held.entries[0], tag: 'like' };
        app.saveState(dan.id, held);
        await tick();
        fake.db.boards[dan.id] = { ...fake.db.boards[dan.id], v: 'private' };
        app = await boot();

        expect(app.listBoards().map(b => b.id)).not.toContain(dan.id);
    });

    it('shows the experts\x27 reading of a player the visitor only tagged', async () => {
        let app = await boot();
        await app.startSeason(2027);
        await tick();
        await app.openBoardEntries([BOARD]);
        const player = app.loadRegistry().find(p => p.position === 'EDGE' && p.inPools?.length);
        await app.writeEntries(BOARD, [{ ...app.makeEntry(player.name, player.position, player.school, player.id), tag: 'like' }]);
        await tick();
        expect(app.loadState(BOARD).entries[0].position).toBe('EDGE');
        experts2027();
        fake.db.boards[BOARD] = officialBoard('Official');
        fake.db[`boards/${BOARD}/entries`] = { [player.id]: { p: 'LB.O', r: 1, i: 1, w: 1 } };
        app = await boot();
        await app.openBoardEntries([BOARD]);
        await tick();

        expect(app.loadState(BOARD).entries[0]).toMatchObject({ position: 'LB.O', round: 1, tag: 'like' });
    });

    it('starts and leaves nothing while an expert\x27s access is not yet confirmed', async () => {
        const app = await boot();
        app.setCurrentUser({ id: 'ex', unconfirmed: true });

        await expect(app.startSeason(2027)).rejects.toThrow(/not been checked/);
        expect(await app.scrapSeason()).toMatchObject({ ok: false, reason: 'unconfirmed' });
        expect(layer().seasons).toBeUndefined();
    });

    it('adds to the list of players it has, also before that list was read', async () => {
        const app = await boot();
        app.markSeason(['x1', 'x2'], 's_2026', { cast: true });
        await tick();
        vi.resetModules();
        const { markSeason } = await import('../../src/utils/seasonPlayers');
        await (await import('../../src/data/repository')).repository.start();
        markSeason(['x3'], 's_2026', { cast: true });
        await tick();

        expect(layer()['seasons/s_2026/setup'].cast.pool).toEqual(['x1', 'x2', 'x3']);
    });
});

describe('what a visitor changes on the experts\x27 boards', () => {
    const edge = app => app.loadRegistry().find(p => p.position === 'EDGE' && p.inPools?.length);

    it('keeps their own reading of a player where the experts read him otherwise', async () => {
        let app = await boot();
        const dan = app.listBoards().find(b => b.slug === 'dan');
        const player = edge(app);
        fake.db[`boards/${dan.id}/entries`] = { ...fake.db[`boards/${dan.id}/entries`], [player.id]: { p: 'LB.O', r: 1, i: 1, w: 1 } };
        app = await boot();
        await app.openBoardEntries([dan.id]);
        const shown = () => app.loadState(dan.id).entries.find(e => e.playerId === player.id);
        const change = async (patch) => {
            app.saveState(dan.id, { ...app.loadState(dan.id), entries: app.loadState(dan.id).entries.map(e => (e.playerId === player.id ? { ...e, ...patch } : e)) });
            await tick();
        };
        await change({ position: 'EDGE' });
        await change({ tag: 'like' });
        app = await boot();
        await app.openBoardEntries([dan.id]);

        expect(shown()).toMatchObject({ position: 'EDGE', tag: 'like' });
    });

    it('does not keep a published board listed that was made private, copy or not', async () => {
        let app = await boot();
        const dan = app.listBoards().find(b => b.slug === 'dan');
        fake.db.boards[dan.id] = { ...fake.db.boards[dan.id], o: 'dan-uid', v: 'public' };
        // What the version before this one left behind: a whole copy of the record.
        localStorage.setItem('db_own_firebase_v1', JSON.stringify({ v: 4, mine: { boards: { [dan.id]: { ...fake.db.boards[dan.id], u: 1 } } } }));
        fake.db.boards[dan.id] = { ...fake.db.boards[dan.id], v: 'private' };
        app = await boot();

        expect(app.listBoards().map(b => b.id)).not.toContain(dan.id);
    });
});

describe('whatever a visitor does', () => {
    it('sends nothing to the database: a season, players, folding one into another, a board', async () => {
        const app = await boot();
        const before = structuredClone(fake.db);
        await app.startSeason(2027);
        const [first, second] = app.createPlayers([
            { name: 'Visitor One', position: 'QB', draftYear: 2027 }, { name: 'Visitor Two', position: 'QB', draftYear: 2027 },
        ]);
        const { merge } = await import('../../src/utils/playerRegistry');
        expect(await merge(first, second)).toBe(true);
        await app.createBoard({ label: 'Mine', authorName: 'A Visitor' });
        await tick();

        expect(fake.db).toEqual(before);
        expect(Object.keys(layer().players ?? {})).toEqual(expect.arrayContaining([first, second]));
        expect(layer().seasons?.s_2027).toBeDefined();
        expect(Object.values(layer().boards ?? {}).map(b => b.l)).toContain('Mine');
    });
});
