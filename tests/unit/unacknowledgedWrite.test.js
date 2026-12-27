import { describe, it, expect, beforeEach } from 'vitest';
import { createRepository } from '../../src/data/repository';
import { device } from '../../src/data/device';
import { leaveQueued, queued as onDisk } from '../support/memoryBacking';
import { repository } from '../../src/data/repository';
import { importSession } from '../../src/utils/appSession';
import { oldFile } from '../support/oldFile';

/**
 * A write that is neither acknowledged nor refused.
 *
 * Every existing test for the queue makes the store FAIL, which against
 * localStorage is the only way it can misbehave: setItem throws, the promise
 * rejects, `attempt` catches it and the write joins the queue that outlives
 * the tab. That path is well covered.
 *
 * A remote store has a third state. Offline, the Firestore SDK neither
 * resolves nor rejects a write — it buffers it in memory and waits, possibly
 * for ever. Nothing is thrown, so nothing is caught, so nothing is queued.
 * The repository's own note says why that matters: "a queue in memory is a
 * queue that a reload throws away, and a reload is exactly what somebody does
 * when the app seems stuck". An unacknowledged write is PRECISELY the state
 * where the app seems stuck — the indicator says "saving" and never stops.
 *
 * `initializeFirestore` is called without a local cache, so the SDK's own
 * buffer is memory-only too. If the repository has not written the change down
 * either, a reload loses it with no error anywhere.
 */

/** A store that accepts a write and then never answers. */
const hangingAdapter = () => {
    const store = new Map();
    let hang = true;
    return {
        name: 'hanging',
        setHang(v) { hang = v; },
        async load(c) { return { ...(store.get(c) ?? {}) }; },
        set(c, id, doc) {
            if (hang) return new Promise(() => {});   // never settles
            store.set(c, { ...(store.get(c) ?? {}), [id]: doc });
            return Promise.resolve();
        },
        remove() { return hang ? new Promise(() => {}) : Promise.resolve(); },
        commit() { return hang ? new Promise(() => {}) : Promise.resolve(); },
    };
};

const queued = () => onDisk(device);

describe('a write the store never answers', () => {
    beforeEach(() => { globalThis.resetStorage(); });

    it('says it is still saving rather than claiming it saved', async () => {
        const repo = createRepository(hangingAdapter());
        await repo.ready('boards');
        repo.set('boards', 'b1', { n: 'Dan' });
        await new Promise(r => setTimeout(r, 20));

        expect(repo.syncState().state).toBe('saving');
    });

    it('writes it down, so the reload somebody does when it looks stuck does not lose it', async () => {
        const repo = createRepository(hangingAdapter());
        await repo.ready('boards');
        repo.set('boards', 'b1', { n: 'Dan' });
        // Longer than the grace period: a write is only written down once it
        // is slow enough to be in doubt, which is what keeps localStorage from
        // paying for a protection it does not need.
        await new Promise(r => setTimeout(r, 400));

        // The whole promise of the persisted queue is that it outlives the
        // tab. A write still in flight is the one most likely to be sitting
        // there when the tab goes away.
        const saved = await queued();
        expect(saved.map(w => w.id)).toContain('b1');
    });

    it('stops holding it once the store finally acknowledges', async () => {
        const adapter = hangingAdapter();
        adapter.setHang(false);
        const repo = createRepository(adapter);
        await repo.ready('boards');
        // A DIFFERENT id: the repository left hanging by the test above keeps
        // a live grace timer, and it fires into whatever localStorage exists
        // by then. Asserting on 'b1' here would be reading that straggler.
        await repo.set('boards', 'b3', { n: 'Dan' });
        await new Promise(r => setTimeout(r, 400));

        expect((await queued()).map(w => w.id)).not.toContain('b3');
        expect(repo.syncState().state).toBe('saved');
    });
});

describe('two patches to one document, neither answered', () => {
    beforeEach(() => { globalThis.resetStorage(); });

    it('writes both down, not only the newer one', async () => {
        const repo = createRepository(hangingAdapter());
        await repo.ready('players');
        repo.commit('players', [{ id: 'p1', doc: { school: 'Clemson' }, merge: true }]);
        repo.commit('players', [{ id: 'p1', doc: { team: 'KC' }, merge: true }]);
        await new Promise(r => setTimeout(r, 20));

        expect((await queued()).find(w => w.id === 'p1').doc).toEqual({ school: 'Clemson', team: 'KC' });
    });
});

describe('the older of two patches is refused while the newer is unanswered', () => {
    beforeEach(() => { globalThis.resetStorage(); });

    it('takes the refused field off the screen', async () => {
        const answers = [];
        const adapter = {
            ...hangingAdapter(),
            commit: () => new Promise((resolve, reject) => answers.push({ resolve, reject })),
        };
        const repo = createRepository(adapter);
        await repo.ready('players');
        repo.commit('players', [{ id: 'p1', doc: { school: 'Clemson' }, merge: true }]);
        repo.commit('players', [{ id: 'p1', doc: { team: 'KC' }, merge: true }]);
        answers[0].reject(Object.assign(new Error('no'), { code: 'permission-denied' }));
        await new Promise(r => setTimeout(r, 20));

        expect(repo.get('players', 'p1')).toEqual({ team: 'KC' });
    });
});

describe('a whole document is refused while a patch on it is unanswered', () => {
    beforeEach(() => { globalThis.resetStorage(); });

    const stored = { l: 'Dan', o: 'dan', v: 'public' };
    const refusedUnder = async (patch) => {
        let refuse;
        const adapter = {
            ...hangingAdapter(),
            load: async () => ({ b1: { ...stored } }),
            set: () => new Promise((_, reject) => { refuse = reject; }),
        };
        const repo = createRepository(adapter);
        await repo.ready('boards');
        repo.set('boards', 'b1', { l: 'Ryan', o: 'ryan', v: 'private' });
        repo.commit('boards', [{ id: 'b1', doc: patch, merge: true }]);
        refuse(Object.assign(new Error('no'), { code: 'permission-denied' }));
        await new Promise(r => setTimeout(r, 20));
        return repo;
    };

    it('shows what is stored, under the patch', async () => {
        const repo = await refusedUnder({ u: 5 });

        expect(repo.get('boards', 'b1')).toEqual({ ...stored, u: 5 });
    });

    it('writes the patch down as a patch', async () => {
        await refusedUnder({ l: 'A', o: 'b', v: 'c' });

        const saved = (await queued()).find(w => w.id === 'b1' && !w.refused);
        expect(saved.merge).toBe(true);
    });
});

describe('a patch refused while a newer one of the same record is unanswered', () => {
    beforeEach(() => { globalThis.resetStorage(); });

    const twoPatches = async () => {
        const answers = [];
        const adapter = { ...hangingAdapter(), commit: () => new Promise((resolve, reject) => answers.push({ resolve, reject })) };
        const repo = createRepository(adapter);
        await repo.ready('players');
        repo.commit('players', [{ id: 'p1', doc: { school: 'Clemson' }, merge: true }]);
        repo.commit('players', [{ id: 'p1', doc: { team: 'KC' }, merge: true }]);
        answers[0].reject(Object.assign(new Error('no'), { code: 'permission-denied' }));
        await new Promise(r => setTimeout(r, 20));
        return adapter;
    };

    it('both come back after a reload: the newer unsent, the older refused', async () => {
        const adapter = await twoPatches();
        const next = createRepository(adapter);
        await next.start();

        expect(next.syncState()).toMatchObject({ pending: 1, refused: 1 });
        expect(next.refusedWrites()[0].doc).toEqual({ school: 'Clemson' });
        expect((await queued()).find(w => !w.refused).doc).toEqual({ team: 'KC' });
    });

    it('are both in a session file, and neither is taken from it', async () => {
        await twoPatches();
        const file = JSON.parse(oldFile());
        globalThis.resetStorage();
        await importSession(JSON.stringify({ ...file, owner: { id: repository.identity() } }));
        expect(JSON.parse(file.data.pending_writes_v1).map(w => !!w.refused).sort()).toEqual([false, true]);
        expect(await queued()).toEqual([]);
    });
});

describe('a refused write an earlier version kept under the plain id', () => {
    beforeEach(() => { globalThis.resetStorage(); });

    it('stays discarded', async () => {
        leaveQueued('hanging', [{ collection: 'players', id: 'p1', doc: { n: 'x' }, refused: true }]);
        const adapter = { ...hangingAdapter(), name: 'hanging' };
        const repo = createRepository(adapter);
        await repo.start();
        expect(repo.discardRefused()).toBe(1);
        await new Promise(r => setTimeout(r, 20));

        const next = createRepository(adapter);
        await next.start();
        expect(next.syncState().state).toBe('saved');
    });
});
