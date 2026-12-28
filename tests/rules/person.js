/**
 * One person at a time on the app's own data modules, against the emulator and
 * the real rules. A file that uses this mocks data/device, data/firebaseApp
 * (`globalThis.__db`) and utils/auth itself: a mock only works in the test file.
 */
import { vi, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import { emptyDisk } from '../support/memoryBacking';

const storage = new Map();
export const stubStorage = () => vi.stubGlobal('localStorage', {
    getItem: k => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: k => storage.delete(k),
    clear: () => storage.clear(),
});

const EMULATOR = Number(process.env.EMULATOR_HOST?.split(':')[1] ?? 8080);
const environment = (projectId, port) => initializeTestEnvironment({
    projectId,
    firestore: { host: '127.0.0.1', port, rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
});

let env;
export const start = async (projectId) => { env = await environment(projectId, EMULATOR); };

/** A connection of its own that can be cut and put back: the emulator behind a relay. */
export async function cuttable(projectId) {
    const sockets = new Set();
    let open = true;
    const server = createServer((from) => {
        if (!open) { from.destroy(); return; }
        const to = connect(EMULATOR, '127.0.0.1');
        const end = () => { from.destroy(); to.destroy(); };
        [from, to].forEach((s) => { sockets.add(s); s.on('error', end); s.on('close', end); });
        from.pipe(to).pipe(from);
    });
    await new Promise(done => server.listen(0, '127.0.0.1', done));
    const through = await environment(projectId, server.address().port);
    return {
        through,
        cut() { open = false; sockets.forEach(s => s.destroy()); sockets.clear(); },
        restore() { open = true; },
        async close() { await through.cleanup(); sockets.forEach(s => s.destroy()); server.close(); },
    };
}
export const stop = () => env?.cleanup();
export const clear = () => env.clearFirestore();

/** The app's data modules, fresh, as one person: an expert by their uid, or a visitor. */
export async function as(uid, { visitor = false, through = null } = {}) {
    vi.resetModules();
    vi.stubEnv('VITE_BACKEND', 'firebase');
    storage.clear();
    emptyDisk();
    globalThis.__db = (through ?? env).authenticatedContext(uid, visitor ? { firebase: { sign_in_provider: 'anonymous' } } : {
        firebase: { sign_in_provider: 'google.com' }, email: `${uid}@example.com`, email_verified: true,
    }).firestore();
    (await import('../../src/data/who')).answerWho({ currentUserId: () => uid, isExpert: () => !visitor });
    const app = {};
    for (const module of ['data/repository', 'utils/records', 'data/boardEntries', 'data/depthChartStore', 'data/holding',
        'data/draftStore', 'utils/playerRegistry', 'utils/evaluations', 'utils/boardRegistry', 'data/everything']) {
        Object.assign(app, await import(`../../src/${module}`));
    }
    await app.repository.start();
    await app.repository.ready('seasons');
    return app;
}

export async function stored(path, id) {
    let data = null;
    await env.withSecurityRulesDisabled(async (ctx) => {
        data = (await getDoc(doc(ctx.firestore(), path, id))).data() ?? null;
    });
    return data;
}
export async function ids(path) {
    let out = [];
    await env.withSecurityRulesDisabled(async (ctx) => {
        out = (await getDocs(collection(ctx.firestore(), path))).docs.map(d => d.id).sort();
    });
    return out;
}
export async function seed(docs) {
    await env.withSecurityRulesDisabled(async (ctx) => {
        for (const [path, data] of Object.entries(docs)) await setDoc(doc(ctx.firestore(), path), data);
    });
}
/** A write the database took: nothing of it is queued or refused. */
export const landedIn = async (app, path, write) => {
    await write();
    expect(app.repository.isLanded([path]), path).toBe(true);
};

/** Two experts, the first an admin, and a 2026 season the show is in. */
export const PROJECT = {
    'email2author/boss@example.com': { invitedBy: 'x' },
    'email2author/dan@example.com': { invitedBy: 'x' },
    'admins/boss@example.com': { addedBy: 'x' },
    'authors/boss': { n: 'Boss', e: 'boss@example.com', w: 's_1' },
    'authors/dan': { n: 'Dan', e: 'dan@example.com', w: 's_1' },
    'seasons/s_1': { y: 2026, t: 'open' },
    'settings/show': { s: 's_1', f: 's_1', by: 'x', at: 'x' },
};
