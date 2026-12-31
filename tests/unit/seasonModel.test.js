import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * Seasons on the shared build: the real registry, stores and layers, with only
 * the database a stand-in. Charts and markers here load when somebody asks,
 * and a collection an unknown person may not read is refused, as it is live.
 */
const fake = vi.hoisted(() => ({ db: {}, who: null, watchers: new Set(), scopes: new Map(), sent: [], refuse: null }));

vi.mock('../../src/data/backend', async () => {
    const { createLayeredAdapter } = await import('../../src/data/layeredAdapter');
    const scopes = fake.scopes;
    const select = (path) => {
        const scope = scopes.get(path);
        return structuredClone(Object.fromEntries(Object.entries(fake.db[path] ?? {})
            .filter(([, d]) => !scope || d[scope[0]]?.includes(scope[1]))));
    };
    const readable = (path) => {
        if (path === 'authors' && !fake.who) throw Object.assign(new Error('denied'), { code: 'permission-denied' });
    };
    const write = async (items) => {
        items.forEach(({ path, id, doc, merge }) => {
            fake.db[path] = { ...fake.db[path] };
            if (doc === null) delete fake.db[path][id];
            else fake.db[path][id] = merge ? { ...fake.db[path][id], ...doc } : doc;
        });
        fake.watchers.forEach(push => push());
    };
    const adapter = {
        async load(path) { readable(path); return select(path); },
        set: (path, id, doc) => write([{ path, id, doc }]),
        remove: (path, id) => write([{ path, id, doc: null }]),
        commit: (path, changes) => {
            const items = changes.map(c => ({ path, ...c }));
            fake.sent.push(items);
            return write(items);
        },
        commitMany: (items) => { fake.sent.push(items); return write(items); },
        async commitNow(items) {
            if (fake.refuse) throw fake.refuse;
            fake.sent.push(items);
            await write(items);
            return items;
        },
        async clear() {},
        async collections() { return Object.keys(fake.db); },
        scope(path, field, value) { if (field) scopes.set(path, [field, value]); else scopes.delete(path); },
        watch(path, onDocs, onError) {
            const push = () => { try { readable(path); onDocs(select(path)); } catch (err) { onError?.(err); } };
            fake.watchers.add(push);
            Promise.resolve().then(push);
            return () => fake.watchers.delete(push);
        },
        identity: () => fake.who,
        isExpert: () => !!fake.who,
    };
    return {
        BACKENDS: ['firebase'],
        backendName: () => 'firebase',
        createAdapter: () => createLayeredAdapter(adapter, { canWrite: () => !!fake.who }),
    };
});

const rows = (stage, season, who) => `seasons/${season}/charts/${stage}/scopes/${who}/rows`;
const names = async (stage, season, who) => Object.values(fake.db[rows(stage, season, who)] ?? {})
    .flatMap(r => JSON.stringify(r).match(/Kelce|Rice|Worthy/g) ?? []);

/** A page load: every module fresh, the database as it was left. */
const pageLoad = async () => {
    vi.resetModules();
    fake.watchers.clear();
    const registry = { ...await import('../../src/utils/boardRegistry'), ...await import('../../src/utils/seasons'), ...await import('../../src/utils/seasonChange'), ...await import('../../src/utils/people') };
    const charts = await import('../../src/data/depthChartStore');
    const draft = await import('../../src/data/draftStore');
    const init = await import('../../src/utils/seasonInit');
    const { repository } = await import('../../src/data/repository');
    const ownDraft = await import('../../src/data/ownDraft');
    await repository.start();
    await Promise.all([registry.openBoards(), draft.openDraft()]);
    const season = registry.viewedSeason()?.id ?? null;
    await Promise.all([charts.openDepthCharts(season), init.openSetup(season)]);
    return { ...registry, ...charts, ...draft, ...ownDraft, repository };
};
const settle = () => new Promise(done => setTimeout(done, 30));
const chart = name => ({
    positionConfig: { offense: [{ id: 'te', label: 'TE', slots53: 3 }], defense: [] },
    depthChart: { te: [{ name, playerId: 'p1' }] }, reserve: [], cuts: [],
});

beforeEach(() => {
    globalThis.resetStorage();
    fake.scopes.clear();
    fake.sent = [];
    fake.refuse = null;
    fake.who = 'me';
    fake.db = {
        seasons: { s_2026: { y: 2026, t: 'open' } },
        settings: { show: { s: 's_2026' } },
        authors: { me: { n: 'Me' }, other: { n: 'Other' } },
        players: { p1: { n: 'Travis Kelce', p: 'TE', z: ['s_2026'] } },
        boards: {}, author_names: {}, draft_state: {},
    };
});

describe('entering a season', () => {
    it('carries the roster over, as the control', async () => {
        const app = await pageLoad();
        app.writeChart('rosterState', 's_2026', chart('Kelce'));
        await settle();
        await app.startSeason(2027);
        await settle();
        expect(await names('fa_state_v1', 's_2027', 'me')).toEqual(['Kelce']);
        expect(fake.db.authors.me.w).toBe('s_2027');
    });

    it('carries it over when another season is on screen', async () => {
        let app = await pageLoad();
        app.writeChart('rosterState', 's_2026', chart('Kelce'));
        await settle();
        fake.db.seasons.s_2025 = { y: 2025, t: 'open' };
        app = await pageLoad();
        app.setViewedSeason('s_2025');
        app = await pageLoad();
        await app.startSeason(2027);
        await settle();
        expect(await names('fa_state_v1', 's_2027', 'me')).toEqual(['Kelce']);
    });

    it.each([['others are still there', 's_2027', false], ['nobody else is there', 's_2026', true]])(
        'starts over after rolling back, when %s', async (_, otherIn, scrapped) => {
            let app = await pageLoad();
            app.writeChart('rosterState', 's_2026', chart('Kelce'));
            await settle();
            await app.startSeason(2027);
            await settle();
            app = await pageLoad();
            app.writeChart('rosterState', 's_2027', chart('Rice'));
            app.writeChart('fa_state_v1', 's_2027', chart('Worthy'));
            fake.db.authors.other.w = otherIn;
            await settle();

            app = await pageLoad();
            expect((await app.scrapSeason()).scrapped).toBe(scrapped);
            await settle();
            // Rolling back wipes this person's roster and free agency, of that year only.
            expect(await names('rosterState', 's_2026', 'me')).toEqual(['Kelce']);
            expect(await names('rosterState', 's_2027', 'me')).toEqual([]);
            expect(await names('fa_state_v1', 's_2027', 'me')).toEqual([]);

            app = await pageLoad();
            await app.startSeason(2027);
            await settle();
            expect(await names('rosterState', 's_2027', 'me')).toEqual([]);
            expect(await names('fa_state_v1', 's_2027', 'me')).toEqual(['Kelce']);
        },
    );

    it.each(['me', 'other'])('leaves the picks made there alone when %s leads', async (lead) => {
        fake.db.seasons.s_2027 = { y: 2027, t: 'open' };
        fake.db['seasons/s_2027/setup'] = { season: { at: 1 } };
        fake.db.draft_state.s_2027 = { o: lead, value: { currentPick: 2, ourPicksLeft: [31] } };
        const app = await pageLoad();
        const { playerFields } = await import('../../src/data/fieldNames');
        fake.db.players.p2 = playerFields.lean({
            name: 'Arch Manning', position: 'QB', draftYear: 2027, draftPick: 1, draftRound: 1, team: 'LV', isUdfa: false, usedIn: ['s_2027'],
        });
        fake.watchers.forEach(push => push());
        await settle();
        expect(app.readDraft('s_2027').draftedPlayers).toHaveLength(1);
        await app.startSeason(2027);
        await settle();
        expect(fake.db.draft_state.s_2027.value).toEqual({ currentPick: 2, ourPicksLeft: [31] });
        const again = await pageLoad();
        expect(again.readDraft('s_2027').draftedPlayers).toHaveLength(1);
        expect(again.readDraft('s_2027').currentPick).toBe(2);
    });
});

describe('two experts and one new season', () => {
    const boardsIn = season => Object.values(fake.db.boards).filter(b => b.s === season);
    const as = async (who) => { fake.who = who; return pageLoad(); };
    const officialRows = () => structuredClone(fake.db[rows('fa_state_v1', 's_2031', 'official')]);

    it('share it without moving each other, and it is scrapped only when the last one leaves', async () => {
        fake.db.authors = { me: { n: 'Me', w: 's_2026' }, other: { n: 'Other', w: 's_2026' } };
        let app = await as('me');
        app.writeChart('rosterState', 's_2026', chart('Kelce'), 'official');
        await settle();
        await app.startSeason(2031);
        await settle();
        expect([fake.db.settings.show.s, fake.db.authors.other.w]).toEqual(['s_2026', 's_2026']);
        const laid = officialRows();
        expect(JSON.stringify(laid)).toContain('Kelce');

        app = await as('other');
        await app.startSeason(2031);
        await settle();
        expect(fake.db.authors.other.w).toBe('s_2031');
        expect(Object.values(fake.db.seasons).filter(s => s.y === 2031)).toHaveLength(1);
        expect(officialRows(), 'the official board is laid once').toEqual(laid);
        const boards = boardsIn('s_2031');
        expect(boards.filter(b => !b.a)).toHaveLength(1);
        expect(boards.map(b => b.o).filter(Boolean).sort()).toEqual(['me', 'other']);

        await (await as('me')).scrapSeason();
        await settle();
        expect(fake.db.seasons.s_2031.t).not.toBe('scrapped');
        await (await as('other')).scrapSeason();
        await settle();
        expect(fake.db.seasons.s_2031.t).toBe('scrapped');
        expect(boardsIn('s_2031')).toHaveLength(boards.length);
        app = await as('other');
        expect(app.listSeasons().map(s => s.year)).not.toContain(2031);

        await app.startSeason(2031);
        await settle();
        expect(fake.db.seasons.s_2031.t).toBe('open');
        expect(boardsIn('s_2031')).toHaveLength(boards.length);
    });
});

describe('the players a page holds after a rollover', () => {
    it('are the new season\x27s and no others', async () => {
        fake.db.players.p_gone = { n: 'Gone Lastyear', p: 'QB', z: ['s_2026'] };
        let app = await pageLoad();
        // As a page does: the players are there before anybody rolls over.
        await (await import('../../src/utils/playerRegistry')).openRegistry();
        app.writeChart('rosterState', 's_2026', chart('Kelce'));
        await settle();
        await app.startSeason(2027);
        await settle();

        app = await pageLoad();
        const { openRegistry, loadRegistry } = await import('../../src/utils/playerRegistry');
        await openRegistry();
        await settle();
        expect(loadRegistry().map(p => p.id)).toEqual(['p1']);
    });
});

describe('somebody who signs in after the page has loaded', () => {
    const signIn = async (season) => {
        fake.db.seasons.s_2027 = { y: 2027, t: 'open' };
        fake.db.authors.me.w = season;
        fake.db.authors.other.w = 's_2027';
        fake.who = null;
        const app = await pageLoad();
        fake.who = 'me';
        const { followSignedInSeason } = await import('../../src/utils/playerRegistry');
        await followSignedInSeason();
        await settle();
        return app;
    };

    it('works in their own season', async () => {
        expect((await signIn('s_2027')).workingSeason().id).toBe('s_2027');
    });

    it('is moved, with a board, by rolling over', async () => {
        const app = await signIn('s_2026');
        await app.startSeason(2028);
        await settle();
        expect(Object.values(fake.db.boards).filter(b => b.o === 'me')).toHaveLength(1);
        expect(fake.db.authors.me.w).toBe('s_2028');
    });

    it('sees who else is working in a season', async () => {
        expect((await signIn('s_2026')).othersWorkingIn('s_2027')).toBe(true);
    });
});

describe('leaving a season', () => {
    it('does not scrap it under somebody who arrived since the page loaded', async () => {
        fake.db.seasons.s_2027 = { y: 2027, t: 'open' };
        fake.db.authors.me.w = 's_2027';
        fake.db.authors.other.w = 's_2026';
        const app = await pageLoad();
        fake.db.authors.other.w = 's_2027';
        fake.watchers.forEach(push => push());
        await settle();
        await app.scrapSeason();
        await settle();
        expect(fake.db.seasons.s_2027.t).toBe('open');
    });
});

describe('rolling back', () => {
    it('wipes your own draft of the season you leave, others still in it or not', async () => {
        fake.db.seasons.s_2027 = { y: 2027, t: 'open' };
        fake.db.settings = { show: { s: 's_2027' } };
        fake.db.authors = { me: { n: 'Me', w: 's_2027' }, other: { n: 'Other', w: 's_2027' } };
        const app = await pageLoad();
        app.writeOwnDraft('s_2027', { on: true });
        await app.scrapSeason();
        expect(app.readOwnDraft('s_2027')).toBeNull();
    });
});

describe('a season everybody has left', () => {
    beforeEach(() => {
        fake.db.seasons.s_2027 = { y: 2027, t: 'open' };
        fake.db.settings.show.s = 's_2027';
        fake.db.authors = { me: { n: 'Me', e: 'me@example.com', w: 's_2027' }, a_dan: { n: 'Dan' } };
        fake.db.admins = { 'me@example.com': { addedBy: 'x' } };
        fake.db.boards = { b_old: { g: 'c', l: 'Consensus', s: 's_2026', v: 'public' }, b_new: { g: 'c', l: 'Consensus', s: 's_2027', v: 'public' } };
    });

    it('is not removed by somebody who is no admin, being the show’s season', async () => {
        fake.db.admins = {};
        fake.db[rows('rosterState', 's_2027', 'official')] = { te: { order: 0, l: 'TE', s: [{ n: 'Kelce' }] } };
        const app = await pageLoad();
        expect(await app.scrapSeason()).toEqual({ ok: false, reason: 'show-season' });
        await settle();
        expect(Object.keys(fake.db[rows('rosterState', 's_2027', 'official')])).toEqual(['te']);
        expect(fake.db.seasons.s_2027.t).toBe('open');
        expect(fake.db.settings.show.s).toBe('s_2027');
    });

    it('is scrapped, whatever authors nobody ever signed in as are still listed', async () => {
        const app = await pageLoad();
        await app.scrapSeason();
        await settle();
        expect(fake.db.seasons.s_2027.t).toBe('scrapped');
    });

    it('has none of its boards offered on a player card', async () => {
        fake.db.seasons.s_2027.t = 'scrapped';
        fake.db.settings.show.s = 's_2026';
        expect((await pageLoad()).allBoards().map(b => b.id)).toEqual(['b_old']);
    });
});

describe('who is in a season', () => {
    const list = season => fake.db[`seasons/${season}/members`]?.all;
    const listWrites = () => fake.sent.flat().filter(i => i.path?.endsWith('/members'));
    const two = () => {
        fake.db.seasons.s_2027 = { y: 2027, t: 'open' };
        fake.db.authors = { me: { n: 'Me', w: 's_2027' }, other: { n: 'Other', w: 's_2027' } };
    };

    it('changes with the working season, in one write', async () => {
        const app = await pageLoad();
        await app.startSeason(2027);
        await settle();
        const move = fake.sent.find(items => items.some(i => i.path === 'authors'));
        expect(move.map(i => [i.path, i.doc])).toEqual([
            ['authors', { w: 's_2027', v: 's_2027' }],
            ['seasons/s_2026/members', { me: false }],
            ['seasons/s_2027/members', { me: true }],
        ]);
    });

    it('gains an expert found working without being on it, and a second start writes nothing', async () => {
        two();
        await (await pageLoad()).joinSeasonList();
        await settle();
        expect(list('s_2027')).toEqual({ me: true });
        expect(listWrites()).toHaveLength(1);
        fake.sent = [];
        await (await pageLoad()).joinSeasonList();
        await settle();
        expect(listWrites()).toEqual([]);
    });

    it('gains nobody who is no expert', async () => {
        two();
        fake.who = null;
        await (await pageLoad()).joinSeasonList();
        await settle();
        expect(listWrites()).toEqual([]);
    });

    it('keeps everything where hiding the season is refused', async () => {
        two();
        fake.db.settings.show.s = 's_2026';
        fake.db.authors.other.w = 's_2026';
        fake.db['seasons/s_2027/members'] = { all: { me: true, other: true } };
        fake.db[rows('rosterState', 's_2027', 'official')] = { te: { order: 0, l: 'TE', s: [{ n: 'Kelce' }] } };
        const app = await pageLoad();
        app.writeChart('rosterState', 's_2027', chart('Rice'));
        await settle();
        fake.refuse = Object.assign(new Error('no'), { code: 'permission-denied' });
        expect(await app.scrapSeason()).toEqual({
            ok: false, reason: 'not-hidden',
            message: 'The database did not allow it. Nothing was changed. In this season: Other.',
        });
        await settle();
        expect(fake.db.seasons.s_2027.t).toBe('open');
        expect(fake.db.authors.me.w).toBe('s_2027');
        expect(await names('rosterState', 's_2027', 'me')).toEqual(['Rice']);
        expect(await names('rosterState', 's_2027', 'official')).toEqual(['Kelce']);
    });

    describe('starting a season again after a scrap that broke off', () => {
        const official = () => names('rosterState', 's_2027', 'official');
        const mine = () => names('rosterState', 's_2027', 'me');
        const left = (members) => {
            fake.db.seasons.s_2027 = { y: 2027, t: 'scrapped' };
            fake.db.authors.me.w = 's_2026';
            if (members) fake.db['seasons/s_2027/members'] = { all: members };
            for (const who of ['official', 'me']) {
                fake.db[rows('rosterState', 's_2027', who)] = { te: { order: 0, l: 'TE', s: [{ n: 'Rice' }] } };
            }
            fake.db.players.p2 = { n: 'Rashee Rice', p: 'WR', z: ['s_2027'], y: 2027, k: 3 };
            fake.db.draft_state.s_2027 = { o: null };
        };

        it('clears the official charts, the picks and, where I am listed as gone, mine', async () => {
            left({ me: false });
            await (await pageLoad()).startSeason(2027);
            await settle();
            expect(await official()).not.toContain('Rice');
            expect(await mine()).not.toContain('Rice');
            expect(fake.db.players.p2.k ?? null).toBeNull();
        });

        it('keeps mine where nothing says I left', async () => {
            left(null);
            await (await pageLoad()).startSeason(2027);
            await settle();
            expect(await official()).not.toContain('Rice');
            expect(await mine()).toContain('Rice');
        });

        it('clears nothing where another reopened the year since the page loaded', async () => {
            left({ me: false });
            const app = await pageLoad();
            fake.db.seasons.s_2027 = { y: 2027, t: 'open' };
            await app.startSeason(2027);
            await settle();
            expect(await official()).toEqual(['Rice']);
            expect(fake.db.players.p2.k).toBe(3);
        });

        it('clears nothing in a season others are still in', async () => {
            left({ me: false });
            fake.db.seasons.s_2027.t = 'open';
            fake.db.seasons.s_2025 = { y: 2025, t: 'open' };
            fake.db.authors.me.w = 's_2025';
            await (await pageLoad()).startSeason(2027);
            await settle();
            expect(await official()).toEqual(['Rice']);
            expect(fake.db.players.p2.k).toBe(3);
        });
    });
});

describe('moving the show', () => {
    it('leaves an expert who never chose a season where they are', async () => {
        fake.db.seasons.s_2027 = { y: 2027, t: 'open' };
        fake.who = 'other';
        await (await pageLoad()).moveShow('s_2027');
        await settle();
        fake.who = 'me';
        expect((await pageLoad()).workingSeason().id).toBe('s_2026');
    });
});

describe('choosing a season to look at', () => {
    const page = async () => {
        fake.db.seasons.s_2027 = { y: 2027, t: 'open' };
        fake.db.authors.me = { n: 'Me', w: 's_2027', v: 's_2027' };
        const app = await pageLoad();
        await settle();
        return app;
    };

    it('is stored before the reload, and nothing on the open page moves', async () => {
        const app = await page();
        await app.chooseSeason('s_2026');
        expect(fake.db.authors.me.v).toBe('s_2026');
        expect(app.viewedSeason().id).toBe('s_2027');
        expect((await pageLoad()).viewedSeason().id).toBe('s_2026');
    });

    it('that the database does not take is said, and nothing is kept to be sent later', async () => {
        const app = await page();
        fake.refuse = Object.assign(new Error('offline'), { code: 'unavailable' });
        await expect(app.chooseSeason('s_2026')).rejects.toThrow('could not be reached');
        fake.refuse = null;
        await settle();
        expect(fake.db.authors.me.v).toBe('s_2027');
        expect((await pageLoad()).viewedSeason().id).toBe('s_2027');
        expect(localStorage.getItem('viewed_season_v1')).not.toBe('s_2026');
    });
});

describe('a page asked before the pointer has arrived', () => {
    it('shows the season the pointer names once it has', async () => {
        fake.db.seasons = { s_2026: { y: 2026, t: 'current' }, s_2027: { y: 2027, t: 'open' } };
        fake.db.settings = { show: { s: 's_2027' } };
        fake.who = null;
        vi.resetModules();
        const registry = { ...await import('../../src/utils/boardRegistry'), ...await import('../../src/utils/seasons'), ...await import('../../src/utils/seasonChange'), ...await import('../../src/utils/people') };
        const { repository } = await import('../../src/data/repository');
        await repository.ready('seasons');
        registry.viewedSeason();
        await repository.ready('settings');
        expect(registry.viewedSeason().id).toBe('s_2027');
    });
});

describe('a setting written before the pointer has arrived', () => {
    it('does not pass for the pointer having been read', async () => {
        fake.db.seasons = { s_2026: { y: 2026, t: 'current' }, s_2027: { y: 2027, t: 'open' } };
        fake.db.settings = { show: { s: 's_2027' } };
        fake.who = null;
        vi.resetModules();
        const registry = { ...await import('../../src/utils/boardRegistry'), ...await import('../../src/utils/seasons'), ...await import('../../src/utils/seasonChange'), ...await import('../../src/utils/people') };
        const { repository } = await import('../../src/data/repository');
        await repository.ready('seasons');
        repository.commit('settings', [{ id: 'app', doc: { x: 1 }, merge: true }]);
        registry.viewedSeason();
        await repository.ready('settings');
        expect(registry.viewedSeason().id).toBe('s_2027');
    });
});
