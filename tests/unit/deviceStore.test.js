import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createDeviceStore } from '../../src/data/deviceStore';

/** A database that can be slow, fail or never answer, as the real one can. */
function fakeBacking({ fail = () => false, hang = () => false } = {}) {
    const data = new Map();
    const batches = [];
    const at = key => JSON.stringify(key);
    return {
        data,
        batches,
        async readAll() { return [...data.values()]; },
        async write(changes) {
            if (hang()) await new Promise(() => {});
            if (fail()) throw new Error('quota');
            batches.push(changes.length);
            changes.forEach(c => (c.gone ? data.delete(at(c.key)) : data.set(at(c.key), { key: c.key, v: c.v, doc: c.doc })));
        },
    };
}
const notes = () => Array.from({ length: globalThis.localStorage.length }, (_, i) => globalThis.localStorage.key(i))
    .filter(k => k.startsWith('note_'));
const tick = () => new Promise(done => setTimeout(done, 0));
const opened = async (backing, options) => {
    const store = createDeviceStore(backing, options);
    await store.open();
    return store;
};

beforeEach(() => { globalThis.resetStorage(); });

describe('the device store', () => {
    it('answers at once, keeps for the next page and groups a turn into one transaction', async () => {
        const backing = fakeBacking();
        const store = await opened(backing);
        store.put('mine', 'boards', 'b1', { l: 'One' });
        store.put('mine', 'boards', 'b2', null);
        expect(store.get('mine', 'boards', 'b1')).toEqual({ l: 'One' });
        await store.settled();

        expect(backing.batches).toEqual([2]);
        expect(notes()).toEqual([]);
        const next = await opened(backing);
        expect(next.collection('mine', 'boards')).toEqual({ b1: { l: 'One' }, b2: null });
    });

    it('does not lose a change the database had not confirmed when the page left', async () => {
        let hanging = true;
        const backing = fakeBacking({ hang: () => hanging });
        const store = await opened(backing);
        store.put('mine', 'boards', 'b1', { l: 'Unconfirmed' });
        expect(notes()).toHaveLength(1);
        await tick();

        hanging = false;
        const next = await opened(backing);
        expect(next.get('mine', 'boards', 'b1')).toEqual({ l: 'Unconfirmed' });
        expect(backing.data.size).toBe(1);
        expect(notes()).toEqual([]);
    });

    it('does not put an old note over a newer record', async () => {
        const stuck = fakeBacking({ hang: () => true });
        (await opened(stuck)).put('mine', 'boards', 'b1', { l: 'Old' });
        await tick();

        const backing = fakeBacking();
        backing.data.set('newer', { key: ['mine', 'boards', 'b1'], v: Date.now() * 2000, doc: { l: 'New' } });
        const later = await opened(backing);
        expect(later.get('mine', 'boards', 'b1')).toEqual({ l: 'New' });
    });

    it('keeps the notes of two pages apart', async () => {
        const stuck = fakeBacking({ hang: () => true });
        const one = await opened(stuck), two = await opened(stuck);
        one.put('mine', 'boards', 'one', { l: '1' });
        two.put('mine', 'boards', 'two', { l: '2' });
        expect(notes()).toHaveLength(2);

        const next = await opened(fakeBacking());
        expect(Object.keys(next.collection('mine', 'boards')).sort()).toEqual(['one', 'two']);
    });

    it('says so when changes cannot be kept, keeps them, and sends them later', async () => {
        let failing = true;
        const backing = fakeBacking({ fail: () => failing });
        const store = createDeviceStore(backing);
        const said = [];
        store.onProblem(e => said.push(e?.message ?? null));
        await store.open();
        await store.put('mine', 'boards', 'b1', { l: 'Kept' });
        expect(said).toEqual(['quota']);
        expect(store.get('mine', 'boards', 'b1')).toEqual({ l: 'Kept' });

        failing = false;
        await store.put('mine', 'boards', 'b2', { l: 'Two' });
        await store.settled();
        expect(backing.data.size).toBe(2);
        expect(said).toEqual(['quota', null]);
    });

    it('works from memory where the browser gives no storage', async () => {
        const store = await opened({
            readAll: async () => { throw new Error('blocked'); },
            write: async () => {},
        }, { notes: () => { throw new Error('blocked'); } });
        await store.put('mine', 'boards', 'b1', { l: 'x' });
        expect(store.get('mine', 'boards', 'b1')).toEqual({ l: 'x' });
    });
});

/** What the Reviewer found: a failed read taken for an empty database, and three ways to lose a write. */
describe('a database that could not be read', () => {
    const work = () => {
        const backing = fakeBacking();
        backing.data.set('mine', { key: ['local', 'boards', 'b1'], v: 5, doc: { l: 'MY WORK' } });
        return backing;
    };
    const unreadable = backing => ({ ...backing, readAll: async () => { throw new Error('unreadable'); } });

    it('is not written over, not by what starts an empty store and not by "Try again"', async () => {
        const backing = work();
        const blind = await opened(unreadable(backing));
        expect(blind.readable()).toBe(false);
        await blind.put('local', 'boards', 'b1', { l: 'SHIPPED' });
        await blind.retry();

        expect(backing.batches).toEqual([]);
        expect(notes()).toEqual([]);
        const next = await opened(backing);
        expect(next.get('local', 'boards', 'b1')).toEqual({ l: 'MY WORK' });
    });

    it('leaves the notes of earlier pages for the next one', async () => {
        const stuck = fakeBacking({ hang: () => true });
        (await opened(stuck)).put('mine', 'boards', 'b2', { l: 'Noted' });
        await opened(unreadable(work()));
        expect(notes()).toHaveLength(1);
        expect((await opened(work())).get('mine', 'boards', 'b2')).toEqual({ l: 'Noted' });
    });
});

describe('notes of earlier pages', () => {
    it('stay until what they hold is stored', async () => {
        (await opened(fakeBacking({ hang: () => true }))).put('mine', 'boards', 'b1', { l: 'Noted' });
        await opened(fakeBacking({ fail: () => true }));
        expect((await opened(fakeBacking())).get('mine', 'boards', 'b1')).toEqual({ l: 'Noted' });
    });
});

describe('writes', () => {
    it('are stored or failed once awaited, also while another is under way', async () => {
        let release;
        const backing = fakeBacking();
        const real = backing.write.bind(backing);
        backing.write = async (changes) => {
            if (!release) await new Promise((done) => { release = done; });
            return real(changes);
        };
        const store = await opened(backing);
        store.put('mine', 'boards', 'first', {});
        await tick();
        const second = store.put('mine', 'boards', 'second', {});
        let done = false;
        second.then(() => { done = true; });
        await tick();
        expect(done).toBe(false);
        release();
        await second;
        expect(backing.data.size).toBe(2);
    });

    it('stay newest when the clock is set back', async () => {
        const stuck = fakeBacking();
        const real = stuck.write.bind(stuck);
        let hanging = false;
        stuck.write = changes => (hanging ? new Promise(() => {}) : real(changes));
        const store = await opened(stuck);
        await store.put('mine', 'boards', 'b1', { n: 1 });
        const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
        hanging = true;
        store.put('mine', 'boards', 'b1', { n: 2 });
        now.mockRestore();

        const later = await opened({ ...stuck, write: real });
        expect(later.get('mine', 'boards', 'b1')).toEqual({ n: 2 });
    });
});

describe('a note that was left behind', () => {
    it('is gone once "Try again" stored it, so what is deleted next stays deleted', async () => {
        (await opened(fakeBacking({ hang: () => true }))).put('mine', 'boards', 'b1', { l: 'Noted' });
        let failing = true;
        const backing = fakeBacking({ fail: () => failing });
        const store = await opened(backing);
        failing = false;
        await store.retry();
        await store.remove('mine', 'boards', 'b1');

        expect((await opened(backing)).get('mine', 'boards', 'b1')).toBeUndefined();
    });
});
