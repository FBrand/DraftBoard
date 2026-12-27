import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc } from 'firebase/firestore';

import { createFirebaseAdapter } from '../../src/data/firebaseAdapter';
import { createLayeredAdapter } from '../../src/data/layeredAdapter';
import { createRepository } from '../../src/data/repository';
import { device } from '../../src/data/device';
import { emptyDisk } from '../support/memoryBacking';

// Node has no IndexedDB.
vi.mock('../../src/data/device', async () => {
    const { createDeviceStore } = await import('../../src/data/deviceStore');
    const { memoryBacking } = await import('../support/memoryBacking');
    return { device: (globalThis.__device ??= createDeviceStore(memoryBacking)) };
});

/**
 * The shared build's write chain against the emulator and the real rules:
 * what reaches the database, and what the app says about what did not.
 */
const h = vi.hoisted(() => ({ db: null }));
vi.mock('../../src/data/firebaseApp', () => ({ connect: async () => ({ firestore: h.db }) }));

const storage = new Map();
vi.stubGlobal('localStorage', {
    getItem: k => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: k => storage.delete(k),
    clear: () => storage.clear(),
});

let env;

const database = (uid) => env.authenticatedContext(uid, {
    firebase: { sign_in_provider: 'google.com' },
    email: `${uid}@example.com`,
    email_verified: true,
}).firestore();

/** One browser: its own repository over its own connection. */
async function client(uid, db = database(uid)) {
    h.db = db;
    const repository = createRepository(createLayeredAdapter(
        createFirebaseAdapter({ identity: () => uid }),
        { canWrite: () => true },
    ));
    await repository.start();
    // The adapter takes its connection on first use.
    await repository.ready('seasons');
    return repository;
}

async function stored(path, id) {
    let data = null;
    await env.withSecurityRulesDisabled(async (ctx) => {
        data = (await getDoc(doc(ctx.firestore(), path, id))).data() ?? null;
    });
    return data;
}

async function seed(docs) {
    await env.withSecurityRulesDisabled(async (ctx) => {
        for (const [path, data] of Object.entries(docs)) await setDoc(doc(ctx.firestore(), path), data);
    });
}

beforeAll(async () => {
    env = await initializeTestEnvironment({
        projectId: 'demo-writepath',
        firestore: {
            host: '127.0.0.1',
            port: Number(process.env.EMULATOR_HOST?.split(':')[1] ?? 8080),
            rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'),
        },
    });
});

afterAll(async () => { await env?.cleanup(); });

beforeEach(async () => {
    storage.clear();
    emptyDisk();
    await env.clearFirestore();
    await seed({
        'email2author/dan@example.com': { invitedBy: 'x' },
        'email2author/ryan@example.com': { invitedBy: 'x' },
    });
});

describe('the shared write path, against the rules', () => {
    it('keeps the draft state when the lead is claimed', async () => {
        await seed({ 'draft_state/s1': { value: { currentPick: 41 } } });
        const dan = await client('dan');
        await dan.commitMany([{ collection: 'draft_state', id: 's1', doc: { o: 'dan' }, merge: true }]);
        expect(await stored('draft_state', 's1')).toEqual({ value: { currentPick: 41 }, o: 'dan' });
    });

    it('says refused, keeps it out of the database, and still says so after a reload', async () => {
        await seed({ 'draft_state/s1': { o: 'ryan' } });
        const db = database('dan');
        const dan = await client('dan', db);
        await dan.ready('draft_state');
        await dan.commitMany([{ collection: 'draft_state', id: 's1', doc: { o: 'dan' }, merge: true }]);
        expect(dan.syncState()).toMatchObject({ state: 'failed', refused: 1 });
        expect(await stored('draft_state', 's1')).toEqual({ o: 'ryan' });
        expect(dan.get('draft_state', 's1'), 'a refused write is not shown as stored').toEqual({ o: 'ryan' });

        await device.settled();
        const reloaded = await client('dan', db);
        expect(reloaded.syncState()).toMatchObject({ state: 'failed', refused: 1 });
    });

    it('lands a batch across collections whole or not at all', async () => {
        const dan = await client('dan');
        await dan.commitMany([
            { collection: 'players', id: 'p1', doc: { n: 'Allowed' } },
            { collection: 'email2author', id: 'x@example.com', doc: { invitedBy: 'somebody else' } },
        ]);
        expect(dan.syncState().state).toBe('failed');
        expect(await stored('players', 'p1')).toBeNull();
    });

    it('lets two people change different facts of one player and loses neither', async () => {
        await seed({ 'players/p1': { n: 'Both' } });
        const dan = await client('dan');
        const ryan = await client('ryan');
        await Promise.all([
            dan.commit('players', [{ id: 'p1', doc: { s: 'Miami' }, merge: true }]),
            ryan.commit('players', [{ id: 'p1', doc: { p: 'OT' }, merge: true }]),
        ]);
        expect(await stored('players', 'p1')).toEqual({ n: 'Both', s: 'Miami', p: 'OT' });
    });
});

describe('app-wide settings', () => {
    it('are written by an expert and read by anybody', async () => {
        const dan = await client('dan');
        await dan.commit('settings', [{ id: 'app', doc: { position_value_v1: '["QB"]' }, merge: true }]);
        expect(await stored('settings', 'app')).toEqual({ position_value_v1: '["QB"]' });
        const anon = env.unauthenticatedContext().firestore();
        expect((await getDoc(doc(anon, 'settings', 'app'))).exists()).toBe(true);
        await expect(setDoc(doc(anon, 'settings', 'app'), {})).rejects.toThrow();
    });
});

describe('a season loads only the players it uses', () => {
    beforeEach(async () => {
        await seed({
            'players/in': { n: 'In Pool', z: ['s27'] },
            'players/out': { n: 'Old Veteran', z: ['s26'] },
            'players/none': { n: 'Unmarked' },
        });
    });

    it('holds the season\'s players, and the rest once somebody needs them', async () => {
        const dan = await client('dan');
        dan.scope('players', 'z', 's27');
        await dan.ready('players');
        expect(Object.keys(dan.docs('players'))).toEqual(['in']);

        await dan.unscope('players');
        expect(Object.keys(dan.docs('players')).sort()).toEqual(['in', 'none', 'out']);
    });

    it('widens a followed collection too, and stays widened', async () => {
        const dan = await client('dan');
        dan.scope('players', 'z', 's27');
        const stop = dan.follow('players', () => {});
        await dan.readyVia('players');
        expect(Object.keys(dan.docs('players'))).toEqual(['in']);

        await dan.unscope('players');
        await seed({ 'players/later': { n: 'Added Elsewhere' } });
        await vi.waitFor(() => expect(Object.keys(dan.docs('players'))).toContain('later'), { timeout: 10_000 });
        expect(Object.keys(dan.docs('players'))).toContain('out');
        stop();
    });
});
