import { defineConfig } from 'vitest/config';

// Unit tests for the logic half of the app. The browser suite (Playwright,
// tests/*.spec.js) keeps what only a browser can prove: drag-and-drop,
// clipping, stacking contexts, modals. Everything that is a function of
// values — ranking, identity, draft phase, storage — belongs here, where it
// runs in milliseconds instead of a 20-second app boot.
const ALONE = [
    'auth', 'firebaseAdapter', 'ids', 'seasonModel', 'sharedWritePath', 'draftPhase', 'layeredAdapter', 'layeredReads',
    // It reads the saved queue, which a timer left by another file writes too.
    'unacknowledgedWrite',
    'visitorOnShared',
].map(name => `tests/unit/${name}.test.js`);

export default defineConfig({
    test: {
        setupFiles: ['tests/unit/setup.js'],
        environment: 'node',
        pool: 'threads',
        poolOptions: { threads: { isolate: false } },

        // Two groups. Loading the app's modules again for every file was most
        // of what this suite cost, so the files share them, and setupShared.js
        // clears what they remember. A file that replaces a module, or reloads
        // one, needs its own: list it in ALONE.
        projects: [
            { extends: true, test: { name: 'unit', setupFiles: ['tests/unit/setupShared.js'], include: ['tests/unit/**/*.test.js'], exclude: ALONE } },
            { extends: true, test: { name: 'alone', include: ALONE, testTimeout: 30_000, poolOptions: { threads: { isolate: true } } } },
        ],

        // The suite talks to NOTHING. Vite loads .env.local for tests the same
        // way it does for a dev server, and that file says
        // VITE_BACKEND=firebase with the emulator variable empty — so this
        // suite was running against the live project. It was slow, it spent
        // real read quota on every run, and 26 of its tests failed on a
        // 10-second hook timeout waiting for repository.ready() to come back
        // over the network. Those read as logic failures and were not.
        //
        // memory rather than local, deliberately. memoryAdapter has no
        // loadSync and says so in its header — which is the property that
        // makes it the right stand-in for a remote store: "this collection
        // has not been read yet" stays distinguishable from "this collection
        // is empty", which is the distinction three of today's bugs turned
        // on. The local adapter fills the cache on read and collapses the
        // two, so a suite on it cannot test the case that keeps breaking.
        //
        // The rules suite is the exception and keeps its own config: it exists
        // to ask what Firestore actually stores, so it needs the emulator.
        env: { VITE_BACKEND: 'memory', VITE_FIREBASE_EMULATOR: '' },
    },
});
