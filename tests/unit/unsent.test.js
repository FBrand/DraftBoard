import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRepository } from '../../src/data/repository';
import { device } from '../../src/data/device';

/** What has not reached the database: kept for a file, and said on the bar. */

const refusal = () => Object.assign(new Error('no'), { code: 'permission-denied' });
const away = () => Object.assign(new Error('away'), { code: 'unavailable' });

/** `answer(collection)`: undefined to take the write, an error to fail it, a promise to leave it open. */
const database = (answer, { signIn = true } = {}) => ({
    name: 'test',
    signIn,
    identity: () => 'me',
    isExpert: () => true,
    async load() { return {}; },
    async set(c) { const said = answer(c); if (said instanceof Error) throw said; return said; },
    async remove() {},
});

beforeEach(() => { globalThis.resetStorage(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('unsent', () => {
    it('holds what was refused and what still waits, and nothing that landed', async () => {
        const repo = createRepository(database(c => ({ refused: refusal(), waiting: away() }[c])));
        await repo.set('refused', 'a', { n: 1 });
        await repo.set('waiting', 'b', { n: 2 });
        await repo.set('landed', 'c', { n: 3 });
        expect(repo.unsent().map(w => [w.collection, w.id, w.doc, !!w.refused]).sort()).toEqual([
            ['refused', 'a', { n: 1 }, true],
            ['waiting', 'b', { n: 2 }, false],
        ]);
    });
});

describe('a write nobody answers', () => {
    const open = () => {
        const done = [];
        const repo = createRepository(database(() => new Promise(r => done.push(r))));
        return { repo, done };
    };

    it('is called waiting after 55 seconds, and saved again once it lands', async () => {
        vi.useFakeTimers();
        const { repo, done } = open();
        const states = [];
        repo.onSyncChange(s => states.push(s.state));
        repo.set('boards', 'a', {});
        await vi.advanceTimersByTimeAsync(20_000);
        repo.set('boards', 'b', {});
        await vi.advanceTimersByTimeAsync(34_000);
        expect(repo.syncState()).toMatchObject({ state: 'saving', sending: 2 });

        await vi.advanceTimersByTimeAsync(1_000);
        expect(states.at(-1)).toBe('waiting');
        expect(repo.syncState()).toMatchObject({ state: 'waiting', pending: 2 });

        // The older one lands: the younger is not late yet, and is in its turn.
        done[0]();
        await vi.advanceTimersByTimeAsync(0);
        expect(repo.syncState().state).toBe('saving');
        await vi.advanceTimersByTimeAsync(20_000);
        expect(states.at(-1)).toBe('waiting');
        done[1]();
        await vi.advanceTimersByTimeAsync(0);
        expect(repo.syncState().state).toBe('saved');
    });

    it('is called waiting at once where the browser is offline, and the lost connection is said without one', async () => {
        vi.stubGlobal('navigator', { onLine: false });
        const { repo } = open();
        expect(repo.syncState().state).toBe('offline');
        repo.set('boards', 'a', {});
        expect(repo.syncState()).toMatchObject({ state: 'waiting', pending: 1 });
    });

    it('is never called that where there is no database', async () => {
        vi.stubGlobal('navigator', { onLine: false });
        const repo = createRepository(database(() => undefined, { signIn: false }));
        expect(repo.syncState().state).toBe('saved');
    });

    it('does not hide that the database refused another', async () => {
        vi.stubGlobal('navigator', { onLine: false });
        const repo = createRepository(database(() => refusal()));
        await repo.set('boards', 'a', {});
        expect(repo.syncState()).toMatchObject({ state: 'failed', refused: 1 });
    });
});

describe('what could not be read', () => {
    it('is read again when asked, and whoever listens is told', async () => {
        let up = false;
        const repo = createRepository({
            ...database(() => undefined),
            async load() { return up ? { a: { n: 1 } } : {}; },
            readFailed: () => !up,
            readError: () => (up ? undefined : away()),
            reread() {},
        });
        await repo.ready('boards');
        expect(repo.hasUnread()).toBe(true);
        expect(await repo.rereadUnread()).toBe(false);
        expect(repo.hasUnread()).toBe(true);

        const heard = vi.fn();
        repo.subscribe('boards', heard);
        up = true;
        expect(await repo.rereadUnread()).toBe(true);
        expect(repo.hasUnread()).toBe(false);
        expect(heard).toHaveBeenLastCalledWith({ a: { n: 1 } });
    });
});

describe('the app\x27s own writes', () => {
    const join = repo => repo.commit('seasons/s_1/members', [{ id: 'all', doc: { me: true }, merge: true }], { app: true });
    const silent = { ...database(() => undefined), commit: () => new Promise(() => {}) };

    it('are not kept for after a reload, said on the bar or put in a file', async () => {
        const first = createRepository(silent);
        join(first);
        expect(first.syncState()).toMatchObject({ state: 'saved' });
        expect(first.unsent()).toEqual([]);
        await device.settled();

        const next = createRepository(database(() => undefined));
        await next.start();
        expect(next.syncState()).toMatchObject({ state: 'saved' });
        expect(next.unsent()).toEqual([]);
    });

    it('do not hide a change of the person\x27s to the same list', async () => {
        const repo = createRepository(silent);
        repo.commit('seasons/s_1/members', [{ id: 'all', doc: { me: false }, merge: true }]);
        join(repo);
        expect(repo.unsent()).toHaveLength(1);
    });
});
