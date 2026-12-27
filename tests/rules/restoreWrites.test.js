/**
 * The writers a restore and a backup call, through repository and
 * firebaseAdapter, in the right role, against the real rules. What a restore
 * offers is tests/unit/restore.test.js's.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import { emptyDisk } from '../support/memoryBacking';

// Node has no IndexedDB.
vi.mock('../../src/data/device', async () => {
    const { createDeviceStore } = await import('../../src/data/deviceStore');
    const { memoryBacking } = await import('../support/memoryBacking');
    return { device: (globalThis.__device ??= createDeviceStore(memoryBacking)) };
});
const h = vi.hoisted(() => ({ db: null }));
vi.mock('../../src/data/firebaseApp', () => ({ connect: async () => ({ firestore: h.db }) }));
// The sign-in code answers "who" itself once loaded; here each test says who.
vi.mock('../../src/utils/auth', () => ({ startAuth: async () => {} }));

const storage = new Map();
vi.stubGlobal('localStorage', {
    getItem: k => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: k => storage.delete(k),
    clear: () => storage.clear(),
});

let env;

/** The app's data modules, fresh, as one person: an expert by their uid, or a visitor. */
async function as(uid, { visitor = false } = {}) {
    vi.resetModules();
    vi.stubEnv('VITE_BACKEND', 'firebase');
    storage.clear();
    emptyDisk();
    h.db = env.authenticatedContext(uid, visitor ? { firebase: { sign_in_provider: 'anonymous' } } : {
        firebase: { sign_in_provider: 'google.com' }, email: `${uid}@example.com`, email_verified: true,
    }).firestore();
    (await import('../../src/data/who')).answerWho({ currentUserId: () => uid, isExpert: () => !visitor });
    const app = {};
    for (const module of ['data/repository', 'utils/records', 'data/boardEntries', 'data/depthChartStore',
        'data/holding', 'data/draftStore', 'utils/playerRegistry', 'utils/evaluations', 'data/everything']) {
        Object.assign(app, await import(`../../src/${module}`));
    }
    await app.repository.start();
    await app.repository.ready('seasons');
    return app;
}

async function stored(path, id) {
    let data = null;
    await env.withSecurityRulesDisabled(async (ctx) => {
        data = (await getDoc(doc(ctx.firestore(), path, id))).data() ?? null;
    });
    return data;
}
async function ids(path) {
    let out = [];
    await env.withSecurityRulesDisabled(async (ctx) => {
        out = (await getDocs(collection(ctx.firestore(), path))).docs.map(d => d.id).sort();
    });
    return out;
}
async function seed(docs) {
    await env.withSecurityRulesDisabled(async (ctx) => {
        for (const [path, data] of Object.entries(docs)) await setDoc(doc(ctx.firestore(), path), data);
    });
}
const lead = (app, id) => new Promise((resolve) => { if (!app.claim(app.DRAFT_STATE, id, resolve)) resolve(); });
const unlead = (app, id) => new Promise((resolve) => { if (!app.release(app.DRAFT_STATE, id, resolve)) resolve(); });

/** A write the database took: nothing of it is queued or refused. */
const landedIn = async (app, path, write) => {
    await write();
    expect(app.repository.isLanded([path]), path).toBe(true);
};
const role = (app, id) => new Promise((resolve) => { if (!app.claim(app.MAINTAINERS, id, resolve)) resolve(); });
const back = (app, id) => new Promise((resolve) => { if (!app.release(app.MAINTAINERS, id, resolve)) resolve(); });

beforeAll(async () => {
    env = await initializeTestEnvironment({
        projectId: 'demo-restorewrites',
        firestore: {
            host: '127.0.0.1',
            port: Number(process.env.EMULATOR_HOST?.split(':')[1] ?? 8080),
            rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'),
        },
    });
});
afterAll(async () => { await env?.cleanup(); });

beforeEach(async () => {
    await env.clearFirestore();
    await seed({
        'email2author/boss@example.com': { invitedBy: 'x' },
        'email2author/dan@example.com': { invitedBy: 'x' },
        'admins/boss@example.com': { addedBy: 'x' },
        'authors/boss': { n: 'Boss', e: 'boss@example.com', w: 's_1' },
        'authors/dan': { n: 'Dan', e: 'dan@example.com', w: 's_1' },
        'seasons/s_1': { y: 2026, t: 'open' },
        'settings/show': { s: 's_1', f: 's_1', by: 'x', at: 'x' },
    });
});

const DANS = { g: 'dan', l: 'Dan', a: 'a_dan', o: null, s: 's_1' };
const rows = scope => `seasons/s_1/charts/rosterState/scopes/${scope}/rows`;
const ROW = { order: 0, l: 'QB', c: 2, f: 'offense', s: [{ n: 'Somebody', z: '53' }] };

describe('what a restore writes', () => {
    it('an admin creates a board that is gone, fills it and lets it go', async () => {
        const app = await as('boss');
        await app.repository.ready('boards');
        await landedIn(app, 'boards', () => app.createStoredBoard('b_dan', { ...DANS, zz: 'made up' }, 'boss'));
        await app.repository.ready('boards/b_dan/entries');
        await landedIn(app, 'boards/b_dan/entries', () => app.putEntries('b_dan', { p_1: { r: 2 } }));
        await landedIn(app, 'boards', () => app.holdBoard('b_dan', null));
        expect(await stored('boards', 'b_dan')).toMatchObject({ a: 'a_dan', o: null, l: 'Dan' });
        expect((await stored('boards', 'b_dan')).zz).toBeUndefined();
        expect((await stored('boards/b_dan/entries', 'p_1')).r).toBe(2);
    });

    it('an expert takes their own board back from nobody, and ranks it', async () => {
        await seed({ 'boards/b_dan': DANS });
        const app = await as('dan');
        await app.repository.ready('boards');
        await landedIn(app, 'boards', () => app.holdBoard('b_dan', 'dan'));
        await app.repository.ready('boards/b_dan/entries');
        await landedIn(app, 'boards/b_dan/entries', () => app.putEntries('b_dan', { p_1: { r: 4 } }));
        expect((await stored('boards', 'b_dan')).o).toBe('dan');
        expect((await stored('boards/b_dan/entries', 'p_1')).r).toBe(4);
    });

    it('the shared board is written in the publishing role, which is given back', async () => {
        await seed({ 'boards/b_c': { g: 'consensus', l: 'Consensus', a: null, o: null, s: 's_1' } });
        const app = await as('boss');
        await Promise.all(['boards', 'boards/b_c/entries', 'maintainers'].map(p => app.repository.ready(p)));
        await role(app, 's_1_consensus');
        await landedIn(app, 'boards/b_c/entries', () => app.putEntries('b_c', { p_1: { r: 1 } }));
        await back(app, 's_1_consensus');
        expect((await stored('boards/b_c/entries', 'p_1')).r).toBe(1);
        expect((await stored('maintainers', 's_1_consensus')).o).toBeNull();
    });

    it('the shared board that is gone is created held by nobody, in the publishing role', async () => {
        const app = await as('boss');
        await Promise.all(['boards', 'boards/b_c/entries', 'maintainers'].map(p => app.repository.ready(p)));
        await role(app, 's_1_consensus');
        await landedIn(app, 'boards', () => app.createStoredBoard('b_c', { g: 'consensus', l: 'Consensus', a: null, s: 's_1' }, null));
        await landedIn(app, 'boards/b_c/entries', () => app.putEntries('b_c', { p_1: { r: 1 } }));
        await back(app, 's_1_consensus');
        expect(await stored('boards', 'b_c')).toMatchObject({ a: null, o: null, l: 'Consensus' });
        expect((await stored('boards/b_c/entries', 'p_1')).r).toBe(1);
    });

    it('a player with a pick in the show\x27s year is taken from the draft lead only, who gives it back', async () => {
        const app = await as('boss');
        await Promise.all(['players', 'draft_state'].map(p => app.repository.ready(p)));
        const picked = { p_2: { n: 'Two', y: 2026, k: 5 } };
        await app.putPlayers(picked, {});
        expect(await stored('players', 'p_2')).toBeNull();
        app.repository.discardRefused();

        await lead(app, 's_1');
        await landedIn(app, 'players', () => app.putPlayers(picked, {}));
        await unlead(app, 's_1');
        expect((await stored('players', 'p_2')).k).toBe(5);
        expect((await stored('draft_state', 's_1')).o).toBeNull();
    });

    it('an admin writes the live draft\x27s clock back', async () => {
        const app = await as('boss');
        await app.repository.ready('draft_state');
        const value = { currentPick: 3, ourPicksLeft: [9], remotePicks: [] };
        await landedIn(app, 'draft_state', () => app.putDraftState({ s_1: { value, o: 'dan' } }));
        expect(await stored('draft_state', 's_1')).toEqual({ value });
    });

    it('an expert\x27s own chart comes back private', async () => {
        const app = await as('dan');
        app.askAccess('s_1');
        await Promise.all([app.repository.ready('seasons/s_1/chart_access'), app.repository.ready(rows('dan'))]);
        await landedIn(app, 'seasons/s_1/chart_access', () => app.setChartVisibility('rosterState', 's_1', 'private'));
        await landedIn(app, rows('dan'), () => app.putChart(rows('dan'), { 'O-QB-0': ROW }));
        expect(await stored('seasons/s_1/chart_access', 'rosterState_dan')).toEqual({ v: 'private', o: 'dan' });
        expect((await stored(rows('dan'), 'O-QB-0')).l).toBe('QB');
    });

    it('an admin fills a project: seasons, settings, players, the official chart, one\x27s own remarks', async () => {
        const app = await as('boss');
        const remarks = 'evaluations/p_1/remarks';
        await Promise.all(['players', 'settings', 'maintainers', rows('official'), remarks].map(p => app.repository.ready(p)));
        await landedIn(app, 'seasons', () => app.putSeasons({ s_0: { y: 2025, t: 'open' } }));
        await landedIn(app, 'settings', () => app.putSettings({ show: { s: 's_1', f: 's_1', by: 'y', at: 'y' } }));
        await landedIn(app, 'players', () => app.putPlayers({ p_1: { n: 'One' } }, {}));
        await role(app, 's_1_rosterState');
        await landedIn(app, rows('official'), () => app.putChart(rows('official'), { 'O-QB-0': ROW }));
        await back(app, 's_1_rosterState');
        await landedIn(app, remarks, () => app.putRemarks(remarks, 'boss', { s_1: { s: [{ t: 'said', a: 1 }] } }));
        expect(await ids('seasons')).toEqual(['s_0', 's_1']);
        expect((await stored('settings', 'show')).by).toBe('y');
        expect((await stored('players', 'p_1')).n).toBe('One');
        expect((await stored(rows('official'), 'O-QB-0')).l).toBe('QB');
        expect((await stored(remarks, 'boss')).s_1.s[0].t).toBe('said');
    });
});

describe('what a backup can read', () => {
    const chart = (stage, uid) => ['bands', 'rows'].map(part => `seasons/s_1/charts/${stage}/scopes/${uid}/${part}`);
    const charts = () => seed({
        [`${rows('shows')}/O-QB-0`]: ROW,
        'seasons/s_1/chart_access/rosterState_shows': { v: 'public', o: 'shows' },
        [`${rows('hides')}/O-QB-0`]: ROW,
        'seasons/s_1/chart_access/rosterState_hides': { v: 'private', o: 'hides' },
        'authors/shows': { n: 'Shows', e: 'dan@example.com' },
        'authors/hides': { n: 'Hides', e: 'boss@example.com' },
    });
    /** Reads everything, noting what the rules kept from it. */
    async function read(app) {
        const said = [];
        const log = vi.spyOn(console, 'log').mockImplementation(line => said.push(String(line)));
        globalThis.__DB_TRACE = true;
        try {
            const { data, missing } = await app.readEverything();
            const kept = said.filter(l => l.startsWith('[trace] refused ')).map(l => l.slice(16));
            return { data, missing, kept: [...new Set(kept)].sort() };
        } finally {
            globalThis.__DB_TRACE = false;
            log.mockRestore();
        }
    }

    it('a visitor\x27s holds an expert\x27s public chart and nothing private', async () => {
        await charts();
        const { data, missing, kept } = await read(await as('somebody', { visitor: true }));
        expect(Object.keys(data['seasons/s_1/chart_access'])).toEqual(['rosterState_shows']);
        expect(data[rows('shows')]['O-QB-0'].l).toBe('QB');
        expect(data[rows('hides')]).toBeUndefined();
        expect(missing).toEqual([]);
        // The author records hold emails; a chart nobody shared is for experts.
        expect(kept).toEqual(['authors', ...chart('fa_state_v1', 'shows')]);
    });

    it.each(['dan', 'boss'])('%s\x27s holds nothing of another\x27s private chart, and nothing else is kept from it', async (uid) => {
        await charts();
        const { data, missing, kept } = await read(await as(uid));
        expect(data[rows('hides')]).toBeUndefined();
        expect(data[rows('shows')]).toBeDefined();
        expect(missing).toEqual([]);
        expect(kept).toEqual(chart('rosterState', 'hides'));
    });
});
