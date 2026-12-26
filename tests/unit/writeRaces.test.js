import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRepository } from '../../src/data/repository';
import { createLayeredAdapter } from '../../src/data/layeredAdapter';
import { device } from '../../src/data/device';
import { queued } from '../support/memoryBacking';

/**
 * What happens when answers arrive out of order, through the shared build's own
 * chain: repository, layered store, bridge. Only the database is a stand-in.
 */
const database = (docs) => {
    const db = structuredClone(docs);
    // One entry per write, in order: how long it takes, and whether it fails.
    const plans = [];
    const state = { db, plans, failReads: 0, watchers: new Set(), scope: null };
    const select = path => Object.fromEntries(Object.entries(db[path] ?? {})
        .filter(([, d]) => !state.scope || d[state.scope[0]]?.includes(state.scope[1])));
    const write = async (items) => {
        const plan = plans.shift() ?? {};
        if (plan.takes) await new Promise(done => setTimeout(done, plan.takes));
        if (plan.fails) throw Object.assign(new Error(plan.fails), { code: plan.fails });
        items.forEach(({ path, id, doc, merge }) => {
            db[path] = { ...db[path] };
            if (doc === null) delete db[path][id];
            else db[path][id] = merge ? { ...db[path][id], ...doc } : doc;
        });
    };
    const adapter = {
        name: 'firebase',
        async load(path) {
            if (state.failReads > 0) { state.failReads -= 1; throw Object.assign(new Error('offline'), { code: state.failCode }); }
            return select(path);
        },
        set: (path, id, doc) => write([{ path, id, doc }]),
        remove: (path, id) => write([{ path, id, doc: null }]),
        commit: (path, changes) => write(changes.map(c => ({ path, ...c }))),
        commitMany: items => write(items),
        async clear() {},
        async collections() { return []; },
        scope(path, field, value) { state.scope = field ? [field, value] : null; },
        watch(path, onDocs) {
            const push = () => onDocs(select(path));
            state.watchers.add(push);
            if (state.answersAfter) setTimeout(push, state.answersAfter);
            else Promise.resolve().then(push);
            return () => state.watchers.delete(push);
        },
        identity: () => 'me',
        isExpert: () => true,
    };
    /** Somebody else changes a document, and every open listener hears of it. */
    state.elsewhere = (path, id, patch) => {
        db[path] = { ...db[path], [id]: { ...db[path][id], ...patch } };
        state.watchers.forEach(push => push());
    };
    state.open = () => createRepository(createLayeredAdapter(adapter, { canWrite: () => true }));
    return state;
};

const settle = (ms = 60_000) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => { globalThis.resetStorage(); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('a write that fails after a newer one has landed', () => {
    it('is not queued over it', async () => {
        const store = database({ boards: { b1: { n: 0 } } });
        const repo = store.open();
        await repo.ready('boards');
        store.plans.push({ takes: 200, fails: 'unavailable' }, {});

        repo.set('boards', 'b1', { n: 'older' });
        await settle(20);
        repo.set('boards', 'b1', { n: 'newer' });
        await settle();

        expect(store.db.boards.b1).toEqual({ n: 'newer' });
    });

    it('is not queued again when it was itself a retry', async () => {
        const store = database({ boards: { b1: { n: 0 } } });
        const repo = store.open();
        await repo.ready('boards');
        // Fails at once, then its retry, a second later, hangs and fails too.
        store.plans.push({ fails: 'unavailable' }, { takes: 400, fails: 'unavailable' }, {});

        repo.set('boards', 'b1', { n: 'older' });
        await settle(1100);
        repo.set('boards', 'b1', { n: 'newer' });
        await settle();

        expect(store.db.boards.b1).toEqual({ n: 'newer' });
    });
});

describe('a refused batch across two collections', () => {
    it('leaves what was saved earlier in both on screen', async () => {
        const store = database({ boards: { b1: { n: 1 } }, authors: { a1: { n: 1, x: 1 } } });
        const repo = store.open();
        await Promise.all([repo.ready('boards'), repo.ready('authors')]);
        await repo.set('boards', 'b1', { n: 'saved' });
        await repo.commit('authors', [{ id: 'a1', doc: { x: 'saved' }, merge: true }]);

        store.plans.push({ fails: 'permission-denied' });
        await repo.commitMany([
            { collection: 'boards', id: 'b1', doc: { n: 'refused' } },
            { collection: 'authors', id: 'a1', doc: { n: 'refused' }, merge: true },
        ]);

        expect(repo.get('boards', 'b1')).toEqual({ n: 'saved' });
        expect(repo.get('authors', 'a1')).toEqual({ n: 1, x: 'saved' });
        expect(repo.syncState()).toMatchObject({ state: 'failed', refused: 2 });
    });
});

describe('a followed collection, after loading the rest of it', () => {
    // The first row is the control: without it, a stand-in that never delivered
    // anything would look like the bug.
    it.each([
        ['was never tried', 0, false],
        ['worked', 0, true],
        ['failed once', 1, true],
        ['failed, and so did going back', 2, true],
    ])('still hears about changes when that %s', async (_, failReads, widen) => {
        const store = database({ players: { p1: { z: ['s27'] }, p2: { z: ['s20'] } } });
        const repo = store.open();
        repo.scope('players', 'z', 's27');
        await repo.readyVia('players');
        repo.follow('players', () => {});
        await settle(10);

        store.failReads = failReads;
        if (widen) await repo.unscope('players').catch(() => {});
        await settle(10);

        store.elsewhere('players', 'p1', { k: 12 });
        await settle(10);
        expect(repo.get('players', 'p1')?.k).toBe(12);
    });
});

describe('a queued write that outlives its number', () => {
    it('does not overtake a newer one after a reload', async () => {
        const store = database({ boards: { b1: { n: 0 } } });
        const before = store.open();
        await before.ready('boards');
        // Several writes, so the one left waiting carries a high number.
        await before.set('boards', 'b1', { n: 1 });
        await before.set('boards', 'b1', { n: 2 });
        store.plans.push({ fails: 'unavailable' });
        await before.set('boards', 'b1', { n: 'older' });
        expect(await queued(device)).toHaveLength(1);
        vi.clearAllTimers();

        const after = store.open();
        await after.start();
        await after.ready('boards');
        store.plans.push({ takes: 400, fails: 'unavailable' }, {});
        await settle(1100);
        after.set('boards', 'b1', { n: 'newer' });
        await settle();

        expect(store.db.boards.b1).toEqual({ n: 'newer' });
    });

    it('is not dropped when "Try again" fails for a passing reason', async () => {
        const store = database({ boards: { b1: { n: 0 } } });
        const repo = store.open();
        await repo.ready('boards');
        store.plans.push({ fails: 'permission-denied' });
        await repo.set('boards', 'b1', { n: 'mine' });
        expect(repo.syncState()).toMatchObject({ state: 'failed', refused: 1 });

        // Signed in now, but the connection drops for a moment.
        store.plans.push({ fails: 'unavailable' });
        await repo.retryNow();
        expect(repo.syncState().state).toBe('retrying');
        await settle();

        expect(store.db.boards.b1).toEqual({ n: 'mine' });
    });
});

describe('two patches to one document, answered in the wrong order', () => {
    it('keeps the newer one waiting when the older is refused', async () => {
        const store = database({ players: { p1: { n: 'Old' } } });
        const repo = store.open();
        await repo.ready('players');
        store.plans.push({ takes: 200, fails: 'permission-denied' }, { fails: 'unavailable' });

        repo.commit('players', [{ id: 'p1', doc: { k: 12 }, merge: true }]);
        await settle(10);
        repo.commit('players', [{ id: 'p1', doc: { n: 'New' }, merge: true }]);
        await settle();
        // The refusal stops the timer; a person asks again.
        store.plans.length = 0;
        await repo.retryNow();

        expect(store.db.players.p1.n).toBe('New');
    });

    it('keeps the newer one when "Try again" is pressed while it waits', async () => {
        const store = database({ players: { p1: { n: 'Old' } } });
        const repo = store.open();
        await repo.ready('players');
        store.plans.push({ takes: 200, fails: 'permission-denied' }, { fails: 'unavailable' });

        repo.commit('players', [{ id: 'p1', doc: { k: 12 }, merge: true }]);
        await settle(10);
        repo.commit('players', [{ id: 'p1', doc: { n: 'New' }, merge: true }]);
        // Before the retry a second later: one is refused, one is waiting.
        await settle(300);
        expect(repo.syncState()).toMatchObject({ refused: 1, pending: 1 });
        await repo.retryNow();
        await settle();

        expect(store.db.players.p1).toEqual({ n: 'New', k: 12 });
    });
});

describe('a write made while the rest of a collection is loading', () => {
    it('stays on screen when that load fails', async () => {
        const store = database({ players: { p1: { z: ['s27'] } } });
        const repo = store.open();
        repo.scope('players', 'z', 's27');
        await repo.readyVia('players');

        store.failReads = 1;
        const widening = repo.unscope('players').catch(() => {});
        repo.commit('players', [{ id: 'p1', doc: { k: 12 }, merge: true }]);
        await widening;
        expect(repo.get('players', 'p1')?.k).toBe(12);
    });
});

describe('a collection that is followed before it has answered', () => {
    it('is not reported as read, and empty, before the answer is in', async () => {
        const store = database({ settings: { show: { s: 's_2027' } } });
        store.answersAfter = 500;
        const repo = store.open();
        repo.follow('settings', () => {});
        let seen = 'not yet';
        repo.ready('settings').then(() => { seen = repo.get('settings', 'show')?.s ?? 'nothing'; });

        await settle(100);
        expect(seen).toBe('not yet');
        expect(repo.hasRead('settings')).toBe(false);
        await settle(1000);
        expect(seen).toBe('s_2027');
    });
});

describe('a read the database could not answer', () => {
    it('is reported, unless it was simply refused', async () => {
        const heard = [];
        for (const code of ['unavailable', 'permission-denied']) {
            const store = database({ players: { p1: { n: 'A' } } });
            store.failReads = 1;
            store.failCode = code;
            const repo = store.open();
            repo.onWriteError(d => heard.push([d.op, d.error.code]));
            await repo.ready('players');
        }
        expect(heard).toEqual([['read', 'unavailable']]);
    });
});

describe('a followed collection whose first read failed', () => {
    it('fills in when the listener answers', async () => {
        const store = database({ players: { p1: { n: 'A' } } });
        store.failReads = 1;
        const repo = store.open();
        await repo.ready('players');
        expect(repo.hasRead('players')).toBe(false);

        repo.follow('players', () => {});
        await settle(20);
        expect(repo.get('players', 'p1')?.n).toBe('A');
        expect(repo.hasRead('players')).toBe(true);
    });
});

describe('a refused write that "Try again" gets through', () => {
    it('is on screen again', async () => {
        const store = database({ players: { p1: { n: 'Old' } } });
        const repo = store.open();
        await repo.ready('players');

        store.plans.push({ fails: 'permission-denied' });
        repo.commit('players', [{ id: 'p1', doc: { n: 'New' }, merge: true }]);
        await settle(20);
        expect(repo.get('players', 'p1').n).toBe('Old');

        repo.retryNow();
        await settle(20);
        expect(store.db.players.p1.n).toBe('New');
        expect(repo.get('players', 'p1').n).toBe('New');
    });
});

describe('a read that failed offline and is then refused', () => {
    it('is not counted as missing any longer', async () => {
        const store = database({ authors: {} });
        store.failReads = 1;
        store.failCode = 'unavailable';
        const repo = store.open();
        await repo.ready('authors');
        expect(repo.hasUnread()).toBe(true);

        store.failReads = 1;
        store.failCode = 'permission-denied';
        await repo.ready('authors');
        expect(repo.hasUnread()).toBe(false);
    });
});
