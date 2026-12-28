import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
import { deleteDoc, doc, getDoc, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

const PROJECT = 'demo-rulesreview';
let env;
const as = uid => env.authenticatedContext(uid, { firebase: { sign_in_provider: 'google.com' }, email: `${uid}@example.com`, email_verified: true }).firestore();
const seed = docs => env.withSecurityRulesDisabled(async (c) => { for (const [p, d] of Object.entries(docs)) await setDoc(doc(c.firestore(), p), d); });
const chart = (season, who) => `seasons/${season}/charts/rosterState/scopes/${who}/rows/te`;

beforeAll(async () => {
    const [host, port] = (process.env.EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
    env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { host, port: Number(port), rules: readFileSync('firestore.rules', 'utf8') } });
});
afterAll(() => env?.cleanup());
beforeEach(async () => {
    await env.clearFirestore();
    await seed({
        'email2author/dan@example.com': { invitedBy: 'x' }, 'email2author/ryan@example.com': { invitedBy: 'x' },
        'settings/show': { s: 's_26', f: 's_26' },
        'seasons/s_25': { y: 2025, t: 'open' }, 'seasons/s_26': { y: 2026, t: 'open' },
        'authors/dan': { n: 'Dan', e: 'dan@example.com', w: 's_26' },
        'draft_state/s_26': { o: null, value: { currentPick: 41 } },
        'players/p_1': { n: 'Taken', y: 2026, k: 1, t: 'LV' },
        [chart('s_26', 'official')]: { l: 'TE' }, [chart('s_25', 'official')]: { l: 'TE' },
        'maintainers/s_25_rosterState': { o: 'dan' },
        'boards/b_p': { g: 'p', l: 'Private', a: 'dan', o: 'dan', s: 's_26', v: 'private' },
        'boards/b_p/entries/p_1': { r: 1 },
    });
});

describe('the show, while nobody holds a role in it', () => {
    it('keeps its official roster from an expert who is no maintainer', () => assertFails(deleteDoc(doc(as('ryan'), chart('s_26', 'official')))));
    it('keeps its picks after the lead is released (SPEC 6)', () => assertFails(updateDoc(doc(as('ryan'), 'players/p_1'), { k: null })));
    it('keeps the draft\'s clock', () => assertFails(deleteDoc(doc(as('ryan'), 'draft_state/s_26'))));
});

describe('an older season', () => {
    it('keeps its official roster as it was, from its maintainer too (SPEC 5)', () => assertFails(updateDoc(doc(as('dan'), chart('s_25', 'official')), { l: 'XX' })));
});

describe('a private board', () => {
    it('is not opened to everybody by deleting it', async () => {
        const viewer = env.authenticatedContext('anon', { firebase: { sign_in_provider: 'anonymous' } }).firestore();
        await assertFails(getDoc(doc(viewer, 'boards/b_p/entries/p_1')));
        await deleteDoc(doc(as('dan'), 'boards/b_p')).catch(() => {});
        await assertFails(getDoc(doc(viewer, 'boards/b_p/entries/p_1')));
    });
    it('and a player: no expert deletes a record', () => assertFails(deleteDoc(doc(as('ryan'), 'players/p_1'))));
});

describe('what scrapping needs, once the season is hidden', () => {
    it('still works for an expert who holds no role', async () => {
        await seed({ 'seasons/s_26': { y: 2026, t: 'scrapped' } });
        const db = as('ryan'), b = writeBatch(db);
        b.delete(doc(db, chart('s_26', 'official')));
        b.update(doc(db, 'players/p_1'), { k: null, y: null, t: null });
        b.delete(doc(db, 'draft_state/s_26'));
        await assertSucceeds(b.commit());
    });
});
