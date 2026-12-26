import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * What the screens that read through the layers rely on, on a shared build: the
 * real stores over a database stand-in that answers when asked.
 */
const fake = vi.hoisted(() => ({ db: {}, who: null, down: false }));

vi.mock('../../src/data/backend', async () => {
    const { createStoreAdapter } = await import('../../src/data/storeAdapter');
    const { fromLegacyAdapter } = await import('../../src/data/contract');
    const write = async (items) => {
        items.forEach(({ path, id, doc }) => {
            fake.db[path] = { ...fake.db[path] };
            if (doc === null) delete fake.db[path][id];
            else fake.db[path][id] = doc;
        });
    };
    const adapter = {
        name: 'firebase',
        async load(path) {
            if (fake.down) throw Object.assign(new Error('offline'), { code: 'unavailable' });
            return structuredClone(fake.db[path] ?? {});
        },
        set: (path, id, doc) => write([{ path, id, doc }]),
        remove: (path, id) => write([{ path, id, doc: null }]),
        commit: (path, changes) => write(changes.map(c => ({ path, ...c }))),
        commitMany: write,
        async clear() {},
        identity: () => fake.who ?? 'visitor',
        isExpert: () => !!fake.who,
        newAuthorId: () => fake.who,
    };
    return {
        BACKENDS: ['firebase'],
        backendName: () => 'firebase',
        createAdapter: () => createStoreAdapter(fromLegacyAdapter(adapter), { canWrite: () => !!fake.who }),
    };
});

const load = async () => {
    vi.resetModules();
    return {
        ...await import('../../src/utils/evaluations'),
        ...await import('../../src/data/prospectStore'),
        ...await import('../../src/data/repository'),
    };
};
const tick = () => new Promise(done => setTimeout(done, 10));

beforeEach(() => {
    globalThis.resetStorage();
    fake.db = {};
    fake.who = null;
    fake.down = false;
});

describe('reads through the layers', () => {
    it('opening a card again shows what somebody else wrote since', async () => {
        fake.who = 'dan';
        const app = await load();
        app.addRemark('dan', 'p1', 'note', 'Dan says', 's1');
        await tick();
        await app.openEvaluations(['p1']);
        expect(app.remarksFor('ryan', 'p1')).toEqual([]);

        fake.db['evaluations/p1/remarks'].ryan = { s1: { n: [{ n: 1, t: 'Ryan says', a: 1 }] } };
        await app.openEvaluations(['p1']);

        expect(app.remarksFor('ryan', 'p1').map(r => r.text)).toEqual(['Ryan says']);
        expect(app.remarksFor('dan', 'p1').map(r => r.text)).toEqual(['Dan says']);
    });

    it('a card opened while the connection is down does not mark the page as missing something', async () => {
        const app = await load();
        fake.down = true;

        expect(await app.openEvaluations(['p1'])).toBe(false);

        expect(app.repository.hasUnread()).toBe(false);
    });

    it('a list that cannot be read is missing, one that cannot be read again is not', async () => {
        const app = await load();
        fake.down = true;
        await app.openProspects('s1');
        expect(app.repository.hasUnread()).toBe(true);

        fake.down = false;
        await app.openProspects('s1');
        fake.down = true;
        await app.openProspects('s1');
        expect(app.repository.hasUnread()).toBe(false);
    });

    it('a visitor sees their own remarks before anything is loaded', async () => {
        const first = await load();
        first.addRemark('visitor', 'p1', 'note', 'From the stands', 's1');
        await tick();

        const again = await load();

        expect(again.remarksFor('visitor', 'p1').map(r => r.text)).toEqual(['From the stands']);
    });

    it('a player hidden before the list is in does not bring the others back', async () => {
        fake.db['seasons/s1/prospect_hidden'] = { p1: { at: 1 } };
        const app = await load();
        await app.openProspects('s1');
        app.writeHidden('s1', 'p2');
        await tick();
        const again = await load();

        again.writeHidden('s1', 'p3');
        expect(again.readHidden('s1')).toEqual(expect.arrayContaining(['p2', 'p3']));
        await again.openProspects('s1');
        expect(again.readHidden('s1').sort()).toEqual(['p1', 'p2', 'p3']);
    });
});
