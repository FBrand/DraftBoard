/**
 * The app's own reads and writes for who is who and whose is what, against the
 * real rules. The screens around them: tests/unit and the browser tests.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { PROJECT, as, clear, cuttable, landedIn, seed, start, stop, stored, stubStorage } from './person';

// Node has no IndexedDB.
vi.mock('../../src/data/device', async () => {
    const { createDeviceStore } = await import('../../src/data/deviceStore');
    const { memoryBacking } = await import('../support/memoryBacking');
    return { device: (globalThis.__device ??= createDeviceStore(memoryBacking)) };
});
vi.mock('../../src/data/firebaseApp', () => ({ connect: async () => ({ firestore: globalThis.__db }) }));
// The sign-in code answers "who" itself once loaded; here each test says who.
vi.mock('../../src/utils/auth', () => ({ startAuth: async () => {} }));
stubStorage();

beforeAll(() => start('demo-appwrites'));
afterAll(stop);
beforeEach(async () => { await clear(); await seed(PROJECT); });

const board = (extra) => ({ g: 'ryan', l: 'Ryan', a: 'a_ryan', o: null, s: 's_1', ...extra });
const listed = async (app) => {
    app.askBoards();
    await app.repository.ready('boards');
    return Object.keys(app.repository.docs('boards')).sort();
};

describe('a first sign-in', () => {
    it('writes the author record and the name anybody may read', async () => {
        await seed({ 'email2author/new@example.com': { invitedBy: 'x' } });
        const app = await as('new');
        await app.signInAuthor('new', { name: 'New', email: 'new@example.com', createdAt: 'now' });
        expect(await stored('authors', 'new')).toMatchObject({ e: 'new@example.com', n: 'New' });
        expect(await stored('author_names', 'new')).toEqual({ n: 'New' });
    });

    it('is followed by a name of their own, in both places', async () => {
        await seed({ 'email2author/new@example.com': { invitedBy: 'x' } });
        const app = await as('new');
        await app.signInAuthor('new', { name: 'New', email: 'new@example.com', createdAt: 'now' });
        await app.setName('new', 'Newer');
        expect(await stored('authors', 'new')).toMatchObject({ e: 'new@example.com', n: 'Newer', k: true });
        expect(await stored('author_names', 'new')).toEqual({ n: 'Newer' });
    });
});

describe('an admin\x27s act without a connection', () => {
    it('is not done, and not sent later either', async () => {
        const line = await cuttable('demo-appwrites');
        try {
            const app = await as('boss', { through: line.through });
            line.cut();
            await expect(app.invitePerson('late@example.com', 'boss@example.com', null)).rejects.toThrow(/Nothing was changed/);
            line.restore();
            // A write held back would go now.
            await new Promise(done => setTimeout(done, 15_000));
            expect(await stored('email2author', 'late@example.com')).toBeNull();
        } finally {
            await line.close();
        }
    }, 90_000);
});

describe('the board list, per person', () => {
    const boards = () => seed({
        'boards/b_public': board({ v: 'public' }),
        'boards/b_private': board({ v: 'private', o: 'dan' }),
    });

    it.each([
        ['their owner', 'dan', {}, ['b_private', 'b_public']],
        ['another expert', 'boss', {}, ['b_public']],
        ['a visitor', 'somebody', { visitor: true }, ['b_public']],
    ])('shows a private board to %s or not at all', async (_, uid, options, seen) => {
        await boards();
        expect(await listed(await as(uid, options))).toEqual(seen);
    });
});

describe('an official chart', () => {
    it('is written by the app\x27s chart writer in the publishing role, and by nobody without it', async () => {
        const app = await as('dan');
        const rows = 'seasons/s_1/charts/rosterState/scopes/official/rows';
        await Promise.all([rows, 'seasons/s_1/charts/rosterState/scopes/official/bands', 'maintainers'].map(p => app.repository.ready(p)));
        const chart = { positionConfig: { offense: [{ id: 'QB', label: 'QB', slots53: 2 }], defense: [] }, depthChart: {}, reserve: [], cuts: [] };
        app.writeChart('rosterState', 's_1', chart, 'official');
        await new Promise(done => setTimeout(done, 1000));
        expect(await stored(rows, 'QB')).toBeNull();
        app.repository.discardRefused();

        await new Promise((resolve) => { if (!app.claim(app.MAINTAINERS, 's_1_rosterState', resolve)) resolve(); });
        app.writeChart('rosterState', 's_1', chart, 'official');
        await vi.waitFor(async () => expect(await stored(rows, 'QB')).toMatchObject({ l: 'QB' }));
    });
});

describe('a board and a remark', () => {
    it('claiming writes the ownership', async () => {
        await seed({ 'boards/b_free': board({ v: 'public' }) });
        const app = await as('dan');
        await listed(app);
        await app.repository.ready('authors');
        expect(await app.claimBoard('b_free', 'dan')).toEqual({ ok: true });
        await vi.waitFor(async () => expect((await stored('boards', 'b_free')).o).toBe('dan'));
    });

    it('a remark on somebody else\x27s board is stored under its writer', async () => {
        const app = await as('dan');
        const path = 'evaluations/p_1/remarks';
        await app.repository.ready(path);
        await landedIn(app, path, async () => {
            app.addRemark('dan', 'p_1', 'note', 'reached the database', 's_1');
            await vi.waitFor(async () => expect(await stored(path, 'dan')).not.toBeNull());
        });
        expect(JSON.stringify(await stored(path, 'dan'))).toContain('reached the database');
    });
});
