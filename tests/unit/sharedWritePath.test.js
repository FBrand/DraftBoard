import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * The shared build's write chain as the app builds it, with only the Firebase
 * SDK replaced. No rules are enforced; `h.deny` stands in for a refusal.
 */
const h = vi.hoisted(() => ({ db: new Map(), deny: false, commits: 0 }));
vi.mock('../../src/data/firebaseApp', () => ({ connect: async () => ({ firestore: {} }) }));
vi.mock('firebase/firestore', () => ({
    doc: (_db, path, id) => `${path}/${id}`,
    writeBatch: () => {
        const ops = [];
        return {
            set: (ref, data, o) => ops.push(() => h.db.set(ref, o?.merge ? { ...h.db.get(ref), ...data } : data)),
            delete: ref => ops.push(() => h.db.delete(ref)),
            commit: async () => {
                if (h.deny) throw Object.assign(new Error('denied'), { code: 'permission-denied' });
                h.commits += 1;
                ops.forEach(f => f());
            },
        };
    },
    collection: (_db, path) => path,
    getDocs: async () => ({ forEach() {} }),
}));

async function chain() {
    const { createFirebaseAdapter } = await import('../../src/data/firebaseAdapter');
    const { fromLegacyAdapter } = await import('../../src/data/contract');
    const { createStoreAdapter } = await import('../../src/data/storeAdapter');
    const { createRepository } = await import('../../src/data/repository');
    const adapter = createStoreAdapter(
        fromLegacyAdapter(createFirebaseAdapter({ identity: () => 'me' })),
        { canWrite: () => true },
    );
    return { adapter, repository: createRepository(adapter) };
}

beforeEach(async () => {
    // The store persists on the next tick; let an earlier test's finish first.
    await new Promise(r => setTimeout(r, 10));
    localStorage.clear();
    h.db.clear();
    h.deny = false;
    h.commits = 0;
});

describe('the shared write path', { timeout: 30_000 }, () => {
    it('keeps the rest of a document on a merge', async () => {
        const { repository } = await chain();
        h.db.set('draft_state/s1', { value: { currentPick: 41 } });
        await repository.commitMany([{ collection: 'draft_state', id: 's1', doc: { o: 'me' }, merge: true }]);
        expect(h.db.get('draft_state/s1')).toEqual({ value: { currentPick: 41 }, o: 'me' });
    });

    it('says refused, shows nothing stored, and still says so after a reload', async () => {
        const { repository } = await chain();
        h.deny = true;
        await repository.set('players', 'p1', { n: 'Nobody' });
        expect(repository.syncState()).toMatchObject({ state: 'failed', refused: 1 });
        expect(repository.get('players', 'p1')).toBeFalsy();
        expect((await chain()).repository.syncState()).toMatchObject({ state: 'failed', refused: 1 });
    });

    it('lands a batch across collections whole or not at all', async () => {
        const { repository } = await chain();
        await repository.commitMany([
            { collection: 'boards', id: 'b1', doc: { l: 'Dan' } },
            { collection: 'authors', id: 'a1', doc: { n: 'Dan' } },
        ]);
        expect(h.commits).toBe(1);
        h.deny = true;
        await repository.commitMany([
            { collection: 'boards', id: 'b2', doc: { l: 'x' } },
            { collection: 'authors', id: 'a2', doc: { n: 'x' } },
        ]);
        expect([h.db.has('boards/b2'), h.db.has('authors/a2')]).toEqual([false, false]);
    });

    it('holds an older build\'s unsent writes until somebody sends them', async () => {
        localStorage.setItem('db_own_firebase_v1', JSON.stringify({
            unsent: [{ collection: 'players', id: 'p1', doc: { n: 'Old' } }],
        }));
        const { repository } = await chain();
        expect(repository.syncState()).toMatchObject({ state: 'stranded', stranded: 1 });
        expect(h.db.size).toBe(0);
        await repository.sendStranded();
        expect(h.db.get('players/p1')).toEqual({ n: 'Old' });
        expect(repository.syncState().state).toBe('saved');
    });

    it('keeps both halves of two patches to one record', async () => {
        const { repository } = await chain();
        h.db.set('players/p1', { n: 'Both' });
        // The adapter imports the SDK on first use, and two concurrent first
        // imports can slip past the mock.
        await repository.set('players', 'warm', { n: 'Warm' });
        await Promise.all([
            repository.commit('players', [{ id: 'p1', doc: { s: 'Miami' }, merge: true }]),
            repository.commit('players', [{ id: 'p1', doc: { p: 'OT' }, merge: true }]),
        ]);
        expect(h.db.get('players/p1')).toEqual({ n: 'Both', s: 'Miami', p: 'OT' });
        expect(repository.get('players', 'p1')).toMatchObject({ s: 'Miami', p: 'OT' });
    });
});
