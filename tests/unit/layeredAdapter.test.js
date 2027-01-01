import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createLayeredAdapter } from '../../src/data/layeredAdapter';
import { createRepository } from '../../src/data/repository';
import { createMemoryAdapter } from '../../src/data/memoryAdapter';
import { device } from '../../src/data/device';
import { createDeviceStore } from '../../src/data/deviceStore';
import { disk, leaveQueued, memoryBacking } from '../support/memoryBacking';

/** What storeAdapter.test.js does not cover: following, private writes, the saved file. */
const tick = () => new Promise(done => setTimeout(done, 0));

const pushable = () => {
    let push = null, fail = null;
    return {
        emit: docs => push?.(docs),
        break: error => fail?.(error),
        adapter: {
            name: 'pushy',
            async load() { return {}; },
            async set() {}, async remove() {},
            watch(path, onChange, onError) { push = onChange; fail = onError; return () => { push = null; }; },
        },
    };
};

beforeEach(() => { globalThis.resetStorage(); });

describe('following', () => {
    it('delivers what arrives, with this person\'s own on top', async () => {
        const src = pushable();
        const layered = createLayeredAdapter(src.adapter, { canWrite: () => false });
        const seen = vi.fn();
        layered.watch('players', seen);
        await layered.set('players', 'p_1', { n: 'My version' });

        src.emit({ p_1: { n: 'Theirs' }, p_2: { n: 'Two' } });

        expect(seen).toHaveBeenLastCalledWith({ p_1: { n: 'My version' }, p_2: { n: 'Two' } });
    });

    it('counts a dead listener as a failed read, and says so to the app', () => {
        const src = pushable();
        const onRemoteError = vi.fn();
        const layered = createLayeredAdapter(src.adapter, { onRemoteError });
        layered.watch('players', () => {});

        src.break(new Error('gone'));

        expect(onRemoteError).toHaveBeenCalled();
        expect(layered.readFailed('players')).toBe(true);
    });

    const follower = async () => {
        const src = pushable();
        const repo = createRepository(createLayeredAdapter(src.adapter, {}));
        const said = vi.fn();
        repo.onWriteError(said);
        await repo.ready('boards');
        repo.follow('boards', () => {});
        src.emit({ b_1: { l: 'Dan' } });
        return { src, repo, said };
    };

    it('that dies is said by the repository, with what to do', async () => {
        const { src, said } = await follower();

        src.break(Object.assign(new Error('Quota exceeded.'), { code: 'resource-exhausted' }));

        expect(said).toHaveBeenCalledWith(expect.objectContaining({
            op: 'watch', advice: expect.stringMatching(/Live updates stopped.*Reload/),
        }));
    });

    it('that is refused says nothing and takes nothing off the screen', async () => {
        const { src, repo, said } = await follower();

        src.break(Object.assign(new Error('denied'), { code: 'permission-denied' }));

        expect(said).not.toHaveBeenCalled();
        expect(repo.docs('boards')).toEqual({ b_1: { l: 'Dan' } });
    });

    it('stops when told to', () => {
        const src = pushable();
        const layered = createLayeredAdapter(src.adapter, {});
        const seen = vi.fn();
        layered.watch('players', seen)();

        src.emit({ p_2: { n: 'After' } });

        expect(seen).not.toHaveBeenCalled();
    });
});

describe('a read that fails after one that worked', () => {
    it('counts as failed until one works again, and keeps what was read', async () => {
        const remote = createMemoryAdapter();
        await remote.set('boards', 'b_1', { l: 'Dan' });
        const layered = createLayeredAdapter(remote, {});
        await layered.load('boards');
        const load = vi.spyOn(remote, 'load').mockRejectedValueOnce(new Error('offline'));

        layered.reread('boards');
        expect(await layered.load('boards')).toEqual({ b_1: { l: 'Dan' } });
        expect(layered.readFailed('boards')).toBe(true);

        layered.reread('boards');
        await layered.load('boards');
        expect(layered.readFailed('boards')).toBe(false);
        load.mockRestore();
    });
});

describe('a private write', () => {
    const build = () => {
        const remote = createMemoryAdapter();
        const commit = vi.spyOn(remote, 'commit');
        const commitMany = vi.spyOn(remote, 'commitMany');
        return { remote, commit, commitMany, layered: createLayeredAdapter(remote, { canWrite: () => true }) };
    };

    it('never reaches the backend, and is read back', async () => {
        const { layered, commit, commitMany } = build();
        await layered.set('players', 'p_1', { k: 4 }, { mine: true });
        await layered.commitMany([{ path: 'players', id: 'p_2', doc: { k: 5 } }], { mine: true });

        expect(commit).not.toHaveBeenCalled();
        expect(commitMany).not.toHaveBeenCalled();
        expect(layered.peek('players')).toEqual({ p_1: { k: 4 }, p_2: { k: 5 } });
    });

    it('is merged onto what the backend has when it is a merge', async () => {
        const { layered, remote } = build();
        await remote.set('boards', 'b_1', { l: 'Dan', o: 'dan-uid' });
        await layered.load('boards');
        await layered.commit('boards', [{ id: 'b_1', doc: { u: 1 }, merge: true }], { mine: true });

        expect(layered.peek('boards').b_1).toEqual({ l: 'Dan', o: 'dan-uid', u: 1 });
        expect((await remote.load('boards')).b_1).toEqual({ l: 'Dan', o: 'dan-uid' });
    });
});

describe('the saved file', () => {
    const viewer = () => createLayeredAdapter(createMemoryAdapter(), { canWrite: () => false });

    it('brings own work back after a reload, and a wipe takes it at once', async () => {
        const reloaded = async () => {
            await device.settled();
            const next = createRepository(viewer());
            await next.start();
            return next.adapter;
        };
        await viewer().set('boards', 'b_1', { l: 'My board' });
        const again = await reloaded();
        expect(again.peek('boards')).toEqual({ b_1: { l: 'My board' } });

        await again.clear('boards');
        expect((await reloaded()).peek('boards')).toEqual({});
    });

    it('is written once per tick, not once per write', async () => {
        const layered = viewer();
        // Whatever the test before left in flight is not counted.
        await tick();
        await device.settled();
        const write = vi.spyOn(memoryBacking, 'write');
        for (let i = 0; i < 50; i += 1) layered.set('boards', `b_${i}`, { l: `${i}` });
        await tick();
        expect(write).toHaveBeenCalledTimes(1);
        write.mockRestore();
    });
});

describe('the queue of writes in flight', () => {
    const silent = () => ({
        name: 'silent',
        async load() { return {}; },
        set: () => new Promise(() => {}),
        remove: () => new Promise(() => {}),
        commit: () => new Promise(() => {}),
    });

    it('is saved once per tick, however many writes are waiting', async () => {
        const repo = createRepository(silent());
        // Whatever the test before left in flight is not counted.
        await tick();
        await device.settled();
        const write = vi.spyOn(memoryBacking, 'write');
        for (let i = 0; i < 100; i += 1) repo.set('boards', `b_${i}`, { l: `${i}` });
        await tick();
        await device.settled();
        expect(write).toHaveBeenCalledTimes(1);
        write.mockRestore();
    });

    it('that cannot be saved is said, for an expert whose write is still in flight', async () => {
        const repo = createRepository(createLayeredAdapter(silent(), { canWrite: () => true }));
        disk.fails = true;

        repo.set('boards', 'b_1', { l: 'x' });
        await tick();

        expect(repo.syncState()).toMatchObject({ state: 'failed', unsaved: true });
    });
});

describe('a queue that could not be saved', () => {
    it('stops being reported once the writes have landed', async () => {
        const slow = () => new Promise(done => setTimeout(done, 5));
        const repo = createRepository({ name: 'slow', async load() { return {}; }, set: slow, remove: slow, commit: slow });
        disk.fails = true;

        const written = repo.set('boards', 'b_1', { l: 'x' });
        await tick();
        expect(repo.syncState().unsaved).toBe(true);
        disk.fails = false;
        await written;
        await tick();
        await device.settled();

        expect(repo.syncState().state).toBe('saved');
    });
});

const shared = over => ({
    name: 'pushy',
    async load() { return {}; },
    async set() {}, async remove() {},
    watch: () => () => {},
    ...over,
});
describe('the chain the app builds, over a store it may write', () => {
    const chain = () => {
        const store = createMemoryAdapter();
        return { store, repository: createRepository(createLayeredAdapter(store, { canWrite: () => true })) };
    };

    it('ignores a file from before 22 December, unsent writes and all', async () => {
        localStorage.setItem('db_own_firebase_v1', JSON.stringify({
            mine: { players: { p1: { n: 'Old' } } },
            unsent: [{ collection: 'players', id: 'p1', doc: { n: 'Old' } }],
        }));
        const { store, repository } = chain();
        await repository.start();
        await repository.ready('players');
        expect(repository.get('players', 'p1')).toBeFalsy();
        expect(repository.syncState().state).toBe('saved');
        expect(store.dump().players ?? {}).toEqual({});
    });

    it('keeps both halves of two patches to one record', async () => {
        const { store, repository } = chain();
        await repository.set('players', 'p1', { n: 'Both' });
        await Promise.all([
            repository.commit('players', [{ id: 'p1', doc: { s: 'Miami' }, merge: true }]),
            repository.commit('players', [{ id: 'p1', doc: { p: 'OT' }, merge: true }]),
        ]);
        expect(store.dump().players.p1).toEqual({ n: 'Both', s: 'Miami', p: 'OT' });
        expect(repository.get('players', 'p1')).toMatchObject({ s: 'Miami', p: 'OT' });
    });
});

describe('a browser that gives no storage', () => {
    it('lets the app start where the browser gives no storage at all', async () => {
        const blocked = vi.spyOn(globalThis.localStorage, 'getItem').mockImplementation(() => {
            throw Object.assign(new Error('blocked'), { name: 'SecurityError' });
        });

        await expect(createRepository(createLayeredAdapter(createMemoryAdapter())).start()).resolves.not.toThrow();
        blocked.mockRestore();
    });

    it('starts and says so where the browser database cannot be read', async () => {
        const blocked = () => { throw Object.assign(new Error('blocked'), { name: 'SecurityError' }); };
        const device = createDeviceStore({ readAll: blocked, read: blocked, write: blocked }, { notes: blocked });
        const repo = createRepository(createLayeredAdapter(createMemoryAdapter(), { device }), { device });
        await repo.start();
        expect(repo.syncState()).toMatchObject({ state: 'failed', unread: true });
        expect(repo.syncState().advice).toMatch(/could not be read/);
    });

});

describe('a followed collection whose listener dies before it has answered', () => {
    const dies = code => shared({
        load: () => new Promise(() => {}),
        watch(path, onChange, onError) {
            setTimeout(() => onError(Object.assign(new Error(code), { code })), 0);
            return () => {};
        },
    });
    const open = async (code) => {
        const repo = createRepository(createLayeredAdapter(dies(code), {}));
        const said = vi.fn();
        repo.onWriteError(said);
        const started = Date.now();
        await repo.readyVia('authors');
        await repo.ready('authors');
        return { repo, said, took: Date.now() - started };
    };

    it('is over at once and silent when it was refused', async () => {
        const { repo, said, took } = await open('permission-denied');

        expect(took).toBeLessThan(1000);
        expect(said).not.toHaveBeenCalled();
        expect(repo.hasUnread()).toBe(false);
    });

    it('is one message when the database could not be read', async () => {
        const { repo, said, took } = await open('resource-exhausted');

        expect(took).toBeLessThan(1000);
        expect(said).toHaveBeenCalledTimes(1);
        expect(said).toHaveBeenCalledWith(expect.objectContaining({ op: 'read' }));
        expect(repo.hasUnread()).toBe(true);
    });
});

describe('a saved queue', () => {
    it('comes back with what was waiting and what was refused', async () => {
        const entry = (id, more) => ({ collection: 'boards', id, doc: { l: id }, op: 'set', attempts: 0, ...more });
        leaveQueued([entry('waiting'), entry('refused', { refused: true })]);
        const sent = [];
        const remote = shared({ commit: async (path, changes) => { sent.push(...changes.map(c => c.id)); } });

        const repo = createRepository(createLayeredAdapter(remote, { canWrite: () => true }));
        await repo.start();

        expect(repo.syncState()).toMatchObject({ pending: 1, refused: 1 });
        await repo.retryNow();
        expect(sent.sort()).toEqual(['refused', 'waiting']);
    });
});

describe('a sent change of fields that made a document', () => {
    /** A remote whose writes succeed and whose reads and listener answer what the test says. */
    const remote = ({ partly = false } = {}) => {
        const src = pushable();
        src.answer = {};
        Object.assign(src.adapter, { load: async () => src.answer, commit: async () => {}, partly: () => partly });
        return src;
    };
    const merge = (layered, path, id, doc) => layered.commit(path, [{ id, doc, merge: true }]);

    it.each([
        'seasons/s_1/members', 'maintainers', 'draft_state', 'authors', 'author_names', 'settings',
        'seasons/s_1/setup', 'boards', 'seasons', 'players',
    ])('is shown and not published where %s never answered', async (path) => {
        const layered = createLayeredAdapter(remote().adapter, {});
        await merge(layered, path, 'x', { a: 1 });
        expect(layered.peek(path)).toEqual({ x: { a: 1 } });
        expect(layered.published(path)).toEqual({});
        await merge(layered, path, 'x', { b: 2 });
        expect(layered.peek(path)).toEqual({ x: { a: 1, b: 2 } });
        expect(layered.published(path)).toEqual({});
    });

    it('is published once written whole, also after a removal', async () => {
        const layered = createLayeredAdapter(remote().adapter, {});
        await merge(layered, 'boards', 'x', { a: 1 });
        await layered.set('boards', 'x', { l: 'Whole' });
        expect(layered.published('boards')).toEqual({ x: { l: 'Whole' } });
        await merge(layered, 'boards', 'y', { a: 1 });
        await layered.remove('boards', 'y');
        await layered.set('boards', 'y', { l: 'Again' });
        expect(layered.published('boards').y).toEqual({ l: 'Again' });
    });

    it('is published once the store has answered', async () => {
        const src = remote();
        const layered = createLayeredAdapter(src.adapter, {});
        await merge(layered, 'boards', 'x', { a: 1 });
        src.answer = { x: { l: 'Dan', a: 1 } };
        await layered.load('boards');
        expect(layered.published('boards')).toEqual(src.answer);

        await merge(layered, 'authors', 'x', { a: 1 });
        layered.watch('authors', () => {});
        src.emit({ x: { n: 'Dan' } });
        expect(layered.published('authors')).toEqual({ x: { n: 'Dan' } });
    });

    it('creates a record where the collection was read whole', async () => {
        const layered = createLayeredAdapter(remote().adapter, {});
        await layered.load('settings');
        await merge(layered, 'settings', 'app', { a: 1 });
        expect(layered.published('settings')).toEqual({ app: { a: 1 } });
    });

    it('is not published for a player outside the loaded season, and the next answer drops it', async () => {
        const src = remote({ partly: true });
        const layered = createLayeredAdapter(src.adapter, {});
        layered.watch('players', () => {});
        src.emit({ p_1: { n: 'In' } });
        await merge(layered, 'players', 'p_2', { s: 'x' });
        await merge(layered, 'players', 'p_1', { s: 'y' });
        expect(layered.peek('players').p_2).toEqual({ s: 'x' });
        expect(layered.published('players')).toEqual({ p_1: { n: 'In', s: 'y' } });
        src.emit({ p_1: { n: 'In' } });
        expect(layered.peek('players')).toEqual(layered.published('players'));
    });
});

describe('what is published of a collection', () => {
    const repository = (remote = {}) => createRepository(createLayeredAdapter({
        load: async () => ({}), set: () => new Promise(() => {}), commit: () => new Promise(() => {}), remove: () => new Promise(() => {}), ...remote,
    }, {}));
    const merge = (repo, id, doc) => { repo.commit('players', [{ id, doc, merge: true }]); };

    it('leaves out a waiting change that has no record under it, until the collection is read', async () => {
        const repo = repository();
        merge(repo, 'p_1', { s: 'New' });
        expect(repo.published('players')).toEqual({});
        expect(repo.published('players', { p_1: { n: 'Joe', s: 'Old' } })).toEqual({ p_1: { n: 'Joe', s: 'New' } });
        await repo.ready('players');
        expect(repo.published('players')).toEqual({ p_1: { s: 'New' } });
    });

    it.each(['players', 'boards/b_1/entries', 'evaluations/p_1/remarks'])('keeps a whole record waiting for %s, read or not', async (path) => {
        const repo = repository();
        repo.set(path, 'x', { n: 'New' });
        expect(repo.published(path)).toEqual({ x: { n: 'New' } });
        await repo.ready(path);
        expect(repo.published(path)).toEqual({ x: { n: 'New' } });
    });

    it('leaves out a waiting change to a player outside the one season loaded', async () => {
        const repo = repository({ scope: () => {}, load: async () => ({ p_1: { n: 'In' } }) });
        repo.scope('players', 'u', 's_1');
        await repo.ready('players');
        merge(repo, 'p_2', { s: 'x' });
        expect(repo.published('players')).toEqual({ p_1: { n: 'In' } });
        expect(repo.published('players', { p_2: { n: 'Out' } }).p_2).toEqual({ n: 'Out', s: 'x' });
    });
});
