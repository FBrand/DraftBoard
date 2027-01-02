import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';

/**
 * auth.js's own state machine, without Firebase.
 *
 * `tests/rules/rules.test.js` proves what Firestore PERMITS; nothing proved
 * what this module does with a permit request that errors instead of
 * answering — which is exactly where the "unconfirmed, not demoted" fix
 * lives (see auth.js's startAuth() catch block). Faked the SDK the same way
 * firebaseAdapter.test.js does: real logic, no real project.
 *
 * Boot is deliberately trivial (anonymous, no allowed_users branching) in
 * every test — the interesting transition under test happens as its own
 * explicit fireAuthChange() call afterward, not tangled into startAuth()'s
 * own one-shot-listener wait. Firebase's real listener callback can also
 * fire again from INSIDE signOut()/signInAnonymously() completing, and this
 * fake models that the same way (fireAuthChange re-enters listeners
 * synchronously) — keeping boot() itself free of that avoids a reentrant
 * mock timing trap that has nothing to do with the code under test.
 */

const FAKE_AUTH = {};
let listeners = [];
let allowedResult; // 'yes' | 'no' | Error

// Real Firebase Auth tracks auth.currentUser itself, and startAuth()'s own
// fallback (`if (!auth.currentUser) signInAnonymously()`) reads it.
function fireAuthChange(user) {
    FAKE_AUTH.currentUser = user;
    return Promise.all(listeners.map(fn => fn(user)));
}

function makeUser({ anonymous = false, email = 'dan@example.com', uid = 'u1' } = {}) {
    return {
        uid,
        isAnonymous: anonymous,
        email: anonymous ? null : email,
        displayName: anonymous ? null : 'Dan',
        providerData: anonymous ? [] : [{ providerId: 'google.com' }],
    };
}

vi.mock('../../src/data/firebaseApp', () => ({
    connect: async () => ({ auth: FAKE_AUTH, firestore: {} }),
}));

vi.mock('firebase/auth', () => ({
    onAuthStateChanged: (_auth, cb) => {
        listeners.push(cb);
        return () => { listeners = listeners.filter(fn => fn !== cb); };
    },
    signOut: vi.fn(async () => { await fireAuthChange(null); }),
    signInAnonymously: vi.fn(async () => { await fireAuthChange(makeUser({ anonymous: true })); }),
    signInWithPopup: vi.fn(async () => {
        const user = makeUser();
        FAKE_AUTH.currentUser = user;
        return { user };
    }),
    GoogleAuthProvider: class {},
}));

vi.mock('firebase/firestore', () => ({
    doc: (_db, _collection, id) => ({ id }),
    getDoc: async ({ id }) => {
        if (allowedResult instanceof Error) throw allowedResult;
        // Two different reads land here now: the email2author invite, keyed
        // by address, and the author record, keyed by uid. Only the first
        // decides anything — existence IS the permission — so the uid read
        // answers "no such document" and lets ensureAuthorRecord create one.
        if (id === 'u1') return { exists: () => false, data: () => undefined };
        const found = allowedResult === 'yes' && id === 'dan@example.com';
        return { exists: () => found, data: () => (found ? {} : undefined) };
    },
    // ensureAuthorRecord writes through this on first sign-in. Present so
    // that path actually RUNS in these tests rather than throwing into
    // auth.js's catch, which would hide a real break behind a console.warn.
    setDoc: vi.fn(async () => {}),
}));

/** Boot with a trivial anonymous session — no branching, no reentrancy risk. */
async function bootAnonymous() {
    const auth = await import('../../src/utils/auth');
    const p = auth.startAuth();
    await vi.waitFor(() => expect(listeners.length).toBeGreaterThanOrEqual(2));
    await fireAuthChange(makeUser({ anonymous: true }));
    await p;
    return auth;
}

describe('auth.js state machine', () => {
    // Whichever test runs first in this file pays a one-off cost (module
    // graph / dynamic-import warmup, not application logic) that pushes it
    // past the default timeout on its own. Absorb it here instead of
    // wherever happens to end up first.
    beforeAll(async () => {
        await bootAnonymous();
        vi.resetModules();
        listeners = [];
    }, 15000);

    beforeEach(() => {
        vi.resetModules();
        listeners = [];
        allowedResult = 'yes';
        vi.clearAllMocks();
    });

    it('a check that errors keeps the session and marks it unconfirmed, not demoted', async () => {
        const auth = await bootAnonymous();
        const fb = await import('firebase/auth');
        fb.signOut.mockClear();

        allowedResult = new Error('offline');
        await fireAuthChange(makeUser());

        expect(auth.isExpert()).toBe(false);
        expect(auth.currentUser().unconfirmed).toBe(true);
        expect(auth.currentUser().isAnonymous).toBe(false);
        expect(fb.signOut).not.toHaveBeenCalled();
    });

    it('recheckAccess() resolves an unconfirmed session once the check succeeds', async () => {
        const auth = await bootAnonymous();
        allowedResult = new Error('offline');
        await fireAuthChange(makeUser());
        expect(auth.currentUser().unconfirmed).toBe(true);

        allowedResult = 'yes';
        await auth.recheckAccess();
        expect(auth.isExpert()).toBe(true);
        expect(auth.currentUser().unconfirmed).toBe(false);
        // And the backend, which asks data/who.js, gets the same answers.
        const who = await import('../../src/data/who');
        expect([who.isExpert(), who.currentUserId()]).toEqual([true, auth.currentUserId()]);
    });

    it('asks again by itself while unconfirmed, every half minute and when the connection is back', async () => {
        const auth = await bootAnonymous();
        vi.useFakeTimers();
        const heard = {};
        vi.stubGlobal('window', { addEventListener: (type, fn) => { heard[type] = fn; }, removeEventListener: (type) => { delete heard[type]; }, location: { reload: () => {} } });
        try {
            allowedResult = new Error('offline');
            await fireAuthChange(makeUser());
            await vi.advanceTimersByTimeAsync(30_000);
            expect(auth.currentUser().unconfirmed).toBe(true);

            allowedResult = 'yes';
            await vi.advanceTimersByTimeAsync(30_000);
            expect(auth.isExpert()).toBe(true);
            expect(heard.online).toBeUndefined();

            allowedResult = new Error('offline');
            await fireAuthChange(makeUser());
            allowedResult = 'yes';
            heard.online();
            await vi.advanceTimersByTimeAsync(0);
            expect(auth.currentUser().unconfirmed).toBe(false);
        } finally {
            vi.useRealTimers();
            vi.unstubAllGlobals();
        }
    });

    it('that finds the invite gone keeps what it has to say', async () => {
        const auth = await bootAnonymous();
        vi.useFakeTimers();
        try {
            allowedResult = new Error('offline');
            await fireAuthChange(makeUser());
            allowedResult = 'no';
            await vi.advanceTimersByTimeAsync(30_000);
            expect(auth.isExpert()).toBe(false);
            expect(auth.refusalSaid()).toMatch(/has not been invited/);
        } finally {
            vi.useRealTimers();
        }
    });

    it('a backend that asks who is signed in before anything can answer says so', async () => {
        const who = await import('../../src/data/who');
        const said = vi.spyOn(console, 'error').mockImplementation(() => {});

        expect(who.isExpert()).toBe(false);
        expect(who.currentUserId()).toBeNull();

        expect(said).toHaveBeenCalledTimes(1);
        said.mockRestore();
    });

    it('recheckAccess() demotes on a confirmed rejection', async () => {
        const auth = await bootAnonymous();
        allowedResult = new Error('offline');
        await fireAuthChange(makeUser());
        expect(auth.currentUser().unconfirmed).toBe(true);

        const fb = await import('firebase/auth');
        allowedResult = 'no';
        await expect(auth.recheckAccess()).rejects.toThrow(/has not been invited as an expert/);
        expect(fb.signOut).toHaveBeenCalledTimes(1);
        expect(auth.isExpert()).toBe(false);
    });

    it("demoteToViewer's in-flight guard collapses two concurrent demotions into one", async () => {
        const auth = await bootAnonymous();
        allowedResult = new Error('offline');
        await fireAuthChange(makeUser());
        expect(auth.currentUser().unconfirmed).toBe(true);

        const fb = await import('firebase/auth');
        allowedResult = 'no';
        await Promise.all([
            auth.recheckAccess().catch(() => {}),
            auth.recheckAccess().catch(() => {}),
        ]);
        expect(fb.signOut).toHaveBeenCalledTimes(1);
        expect(fb.signInAnonymously).toHaveBeenCalledTimes(1);
    });
});
