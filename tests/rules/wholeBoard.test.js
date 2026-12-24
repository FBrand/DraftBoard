import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, writeBatch } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { startFrom } from './start.js';

/**
 * A board made from a CSV is saved in one go: 328 placements and the board's
 * own stamp. Firestore allows a rule 20 lookups for a batch, and each placement
 * looks up the board, its owner, the season and the invite.
 */
const port = Number(process.env.EMULATOR_HOST?.split(':')[1] ?? 8080);
const start = (projectId, rules) => initializeTestEnvironment({ projectId, firestore: { host: '127.0.0.1', port, rules } });
const me = env => env.authenticatedContext('dan', {
    firebase: { sign_in_provider: 'google.com' }, email: 'dan@example.com', email_verified: true,
}).firestore();
const wholeBoard = (db) => {
    const batch = writeBatch(db);
    for (let i = 0; i < 328; i += 1) batch.set(doc(db, `boards/b_dan/entries/p_${i}`), { p: 'QB', r: 1, i: 1, w: i, e: 1 });
    batch.set(doc(db, 'boards/b_dan'), { u: 1 }, { merge: true });
    return batch.commit();
};
const SEED = {
    'authors/dan': { n: 'Dan', e: 'dan@example.com', w: 's_2027' },
    'email2author/dan@example.com': { invitedBy: 'x', invitedAt: '2026-01-01' },
    'boards/b_dan': { l: 'Dan', a: 'dan', o: 'dan', s: 's_2027', v: 'expert' },
    'seasons/s_2026': { y: 2026, t: 'current' }, 'seasons/s_2027': { y: 2027, t: 'open' },
    'settings/show': { s: 's_2026', f: 's_2026' },
};

let env, strict;
beforeAll(async () => {
    env = await start('demo-whole-board', readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'));
    // The control: a lookup of its own for every placement, which is over the limit.
    strict = await start('demo-over-limit', `rules_version = '2'; service cloud.firestore { match /databases/{db}/documents {
        match /boards/{b} { allow read, write: if true; }
        match /boards/{b}/entries/{p} { allow write: if !exists(/databases/$(db)/documents/other/$(p)); } } }`);
});
beforeEach(() => startFrom('demo-whole-board', SEED));
afterAll(async () => { await env?.cleanup(); await strict?.cleanup(); });

describe('a whole board in one write', () => {
    it('is accepted, for its owner in the season they work in', { timeout: 240_000 }, async () => {
        await assertSucceeds(wholeBoard(me(env)));
    });

    it('would be refused if every placement needed a lookup of its own', async () => {
        await assertFails(wholeBoard(me(strict)));
    });
});
