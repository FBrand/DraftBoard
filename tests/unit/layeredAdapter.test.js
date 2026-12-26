import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createLayeredAdapter } from '../../src/data/layeredAdapter';
import { createRepository } from '../../src/data/repository';
import { createMemoryAdapter } from '../../src/data/memoryAdapter';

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
        await viewer().set('boards', 'b_1', { l: 'My board' });
        await tick();
        expect(viewer().peek('boards')).toEqual({ b_1: { l: 'My board' } });

        const wiped = viewer();
        await wiped.clear('boards');
        await tick();
        expect(viewer().peek('boards')).toEqual({});
    });

    it('is written once per tick, not once per write', async () => {
        const layered = viewer();
        const write = vi.spyOn(globalThis.localStorage, 'setItem');
        for (let i = 0; i < 50; i += 1) layered.set('boards', `b_${i}`, { l: `${i}` });
        expect(write).not.toHaveBeenCalled();
        await tick();
        expect(write).toHaveBeenCalledTimes(1);
        write.mockRestore();
    });

    it('hands unsent writes an older build saved to the repository, once', async () => {
        localStorage.setItem('db_own_memory_v1', JSON.stringify({
            mine: {}, v: 4, unsent: [{ collection: 'boards', id: 'b_2', doc: { l: 'Not sent' } }],
        }));
        const remote = createMemoryAdapter();
        const repo = createRepository(createLayeredAdapter(remote, { canWrite: () => true }));
        expect(JSON.parse(localStorage.getItem('pending_writes_v1')).map(w => w.id)).toEqual(['b_2']);

        await repo.retryNow();

        expect((await remote.load('boards')).b_2).toEqual({ l: 'Not sent' });
        await tick();
        expect(JSON.parse(localStorage.getItem('db_own_memory_v1')).unsent).toBeUndefined();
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
        const write = vi.spyOn(globalThis.localStorage, 'setItem');
        for (let i = 0; i < 100; i += 1) repo.set('boards', `b_${i}`, { l: `${i}` });
        await tick();
        expect(write.mock.calls.filter(([key]) => key === 'pending_writes_v1')).toHaveLength(1);
        write.mockRestore();
    });

    it('that cannot be saved is said, for an expert whose write is still in flight', async () => {
        const repo = createRepository(createLayeredAdapter(silent(), { canWrite: () => true }));
        const real = globalThis.localStorage.setItem.bind(globalThis.localStorage);
        const full = vi.spyOn(globalThis.localStorage, 'setItem').mockImplementation((key, value) => {
            if (key === 'pending_writes_v1') throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
            real(key, value);
        });

        repo.set('boards', 'b_1', { l: 'x' });
        await tick();

        expect(repo.syncState()).toMatchObject({ state: 'failed', unsaved: true });
        full.mockRestore();
    });
});

describe('a queue that could not be saved', () => {
    it('stops being reported once the writes have landed', async () => {
        const slow = () => new Promise(done => setTimeout(done, 5));
        const repo = createRepository({ name: 'slow', async load() { return {}; }, set: slow, remove: slow, commit: slow });
        const real = globalThis.localStorage.setItem.bind(globalThis.localStorage);
        const full = vi.spyOn(globalThis.localStorage, 'setItem').mockImplementation((key, value) => {
            if (key === 'pending_writes_v1') throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
            real(key, value);
        });

        const written = repo.set('boards', 'b_1', { l: 'x' });
        await tick();
        expect(repo.syncState().unsaved).toBe(true);
        await written;
        await tick();

        expect(repo.syncState().state).toBe('saved');
        full.mockRestore();
    });
});

describe('the file the second store kept on the local build', () => {
    it('hands its unsent writes to the queue and goes', async () => {
        const { localAdapter } = await import('../../src/data/localAdapter');
        localStorage.setItem('db_own_local_v1', JSON.stringify({
            mine: {}, v: 4, unsent: [{ collection: 'evaluations/p1/remarks', id: 'a', doc: { s1: {} } }],
        }));
        const repo = createRepository(localAdapter);
        expect(localStorage.getItem('db_own_local_v1')).toBeNull();

        await repo.retryNow();

        expect(await localAdapter.load('evaluations/p1/remarks')).toEqual({ a: { s1: {} } });
    });
});

const shared = over => ({
    name: 'pushy',
    async load() { return {}; },
    async set() {}, async remove() {},
    watch: () => () => {},
    ...over,
});
/** Fails every save of the queue until restored. */
const queueCannotBeSaved = () => {
    const real = globalThis.localStorage.setItem.bind(globalThis.localStorage);
    return vi.spyOn(globalThis.localStorage, 'setItem').mockImplementation((key, value) => {
        if (key === 'pending_writes_v1') throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
        real(key, value);
    });
};

describe('what older files held is not lost on the way over', () => {
    const late = { collection: 'boards', id: 'b_2', doc: { l: 'Not sent' } };

    it('keeps what was in the second store\'s file through a reload that changes nothing', () => {
        localStorage.setItem('db_own_store(pushy)_v1', JSON.stringify({
            v: 4, mine: { 'evaluations/p1/remarks': { me: { s1: {} } } }, stranded: [late],
        }));
        createLayeredAdapter(shared(), {});

        const again = createLayeredAdapter(shared(), {});

        expect(again.peek('evaluations/p1/remarks')).toEqual({ me: { s1: {} } });
        expect(again.own.stranded()).toEqual([late]);
    });

    it.each(['db_own_pushy_v1', 'db_own_store(pushy)_v1'])('sends an unsent write from %s after a reload, when the queue could not be saved', async (file) => {
        localStorage.setItem(file, JSON.stringify({ v: 4, mine: {}, unsent: [late] }));
        const full = queueCannotBeSaved();
        createRepository(createLayeredAdapter(shared({ commit: () => new Promise(() => {}) }), { canWrite: () => true }));
        await tick();
        full.mockRestore();

        const commit = vi.fn(async () => {});
        const repo = createRepository(createLayeredAdapter(shared({ commit }), { canWrite: () => true }));
        await repo.retryNow();

        expect(commit).toHaveBeenCalledWith('boards', [expect.objectContaining({ id: 'b_2' })]);
    });

    it('lets the app start where the browser gives no storage at all', async () => {
        const { localAdapter } = await import('../../src/data/localAdapter');
        const blocked = vi.spyOn(globalThis.localStorage, 'getItem').mockImplementation(() => {
            throw Object.assign(new Error('blocked'), { name: 'SecurityError' });
        });

        expect(() => createRepository(localAdapter)).not.toThrow();
        blocked.mockRestore();
    });

    it('keeps the local build\'s file until the queue holds its writes', async () => {
        const { localAdapter } = await import('../../src/data/localAdapter');
        localStorage.setItem('db_own_local_v1', JSON.stringify({ v: 4, mine: {}, unsent: [late] }));
        const full = queueCannotBeSaved();

        createRepository(localAdapter);

        expect(localStorage.getItem('db_own_local_v1')).toContain('Not sent');
        full.mockRestore();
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

describe('a saved queue and an older file\'s unsent writes', () => {
    it('are both kept: the queue is read before it is saved again', async () => {
        const entry = (id, more) => ({ collection: 'boards', id, doc: { l: id }, op: 'set', attempts: 0, ...more });
        localStorage.setItem('pending_writes_v1', JSON.stringify([entry('waiting'), entry('refused', { refused: true })]));
        localStorage.setItem('db_own_pushy_v1', JSON.stringify({ v: 4, mine: {}, unsent: [entry('older')] }));
        const sent = [];
        const remote = shared({ commit: async (path, changes) => { sent.push(...changes.map(c => c.id)); } });

        const repo = createRepository(createLayeredAdapter(remote, { canWrite: () => true }));

        expect(repo.syncState()).toMatchObject({ pending: 2, refused: 1 });
        expect(JSON.parse(localStorage.getItem('pending_writes_v1')).map(w => w.id).sort())
            .toEqual(['older', 'refused', 'waiting']);
        await repo.retryNow();
        expect(sent.sort()).toEqual(['older', 'refused', 'waiting']);
    });
});
