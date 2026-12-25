import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, updateDoc, setDoc, deleteDoc, writeBatch } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { startFrom, oneEach } from './start.js';

/** Ways to write what somebody else maintains, and the largest writes that must still fit. */
const PROJECT = 'demo-maintainer-attack';
let env;
const as = oneEach(uid => env.authenticatedContext(uid, {
    firebase: { sign_in_provider: 'google.com' }, email: `${uid}@example.com`, email_verified: true,
}).firestore());
const START = {
    'email2author/keeper@example.com': { invitedBy: 'x' }, 'email2author/other@example.com': { invitedBy: 'x' },
    'authors/keeper': { n: 'Keeper', e: 'keeper@example.com', w: 's_27' }, 'authors/other': { n: 'Other', e: 'other@example.com', w: 's_27' },
    'authors/gone': { n: 'Gone', e: 'gone@example.com' },
    'seasons/s_26': { y: 2026, t: 'open' }, 'seasons/s_27': { y: 2027, t: 'open' }, 'settings/show': { s: 's_26', f: 's_26' },
    'boards/shared': { l: 'Consensus', a: null, o: null, s: 's_26' }, 'boards/next': { l: 'Consensus', a: null, o: null, s: 's_27' },
    'maintainers/s_26_consensus': { o: 'keeper' }, 'maintainers/s_27_consensus': { o: 'keeper' }, 'maintainers/s_26_rosterState': { o: 'keeper' }, 'maintainers/s_26_fa_state_v1': { o: 'gone' },
};
beforeAll(async () => {
    env = await initializeTestEnvironment({ projectId: PROJECT, firestore: {
        host: '127.0.0.1', port: Number(process.env.EMULATOR_HOST?.split(':')[1] ?? 8080),
        rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') } });
});
afterAll(async () => { await env?.cleanup(); });
beforeEach(() => startFrom(PROJECT, START));
const at = (uid, path) => doc(as(uid), path);

describe('somebody who does not maintain the shared board', () => {
    it('cannot move it to a season whose role is free, write, and move it back', async () => {
        await setDoc(at('other', 'seasons/s_x'), { y: 2099, t: 'open' }).catch(() => {});
        await setDoc(at('other', 'maintainers/s_x_consensus'), { o: 'other' }).catch(() => {});
        await updateDoc(at('other', 'boards/shared'), { s: 's_x' }).catch(() => {});
        await assertFails(setDoc(at('other', 'boards/shared/entries/p_1'), { r: 1 }));
    });
    it('cannot delete it', async () => {
        await assertFails(deleteDoc(at('other', 'boards/shared')));
    });
    it('cannot write it in the same breath as claiming a held role', async () => {
        const db = as('other'), b = writeBatch(db);
        b.update(doc(db, 'maintainers/s_26_consensus'), { o: 'other' });
        b.set(doc(db, 'boards/shared/entries/p_1'), { r: 1 });
        await assertFails(b.commit());
    });
});

describe('the largest writes that must fit', () => {
    const whole = (uid, board, extra = () => {}) => {
        const db = as(uid), b = writeBatch(db);
        for (let i = 0; i < 328; i += 1) b.set(doc(db, `boards/${board}/entries/p_${i}`), { p: 'QB', r: 1, i: 1, w: i });
        b.set(doc(db, `boards/${board}`), { u: 1 }, { merge: true });
        extra(db, b);
        return b.commit();
    };
    it('a whole shared board, in the show\'s season and in a later one', async () => {
        await assertSucceeds(whole('keeper', 'shared'));
        await assertSucceeds(whole('keeper', 'next'));
    });
    it('the same with players marked beside it', async () => {
        await assertSucceeds(whole('keeper', 'next', (db, b) => { for (let i = 0; i < 100; i += 1) b.set(doc(db, `players/p_${i}`), { n: `P${i}`, z: ['s_27'] }, { merge: true }); }));
    });
    it('a whole official chart, and taking over one from somebody removed', async () => {
        const db = as('keeper'), b = writeBatch(db);
        for (let i = 0; i < 30; i += 1) b.set(doc(db, `seasons/s_26/charts/rosterState/scopes/official/rows/r${i}`), { l: 'QB' });
        await assertSucceeds(b.commit());
        await assertSucceeds(updateDoc(at('other', 'maintainers/s_26_fa_state_v1'), { o: 'other' }));
        await assertSucceeds(setDoc(at('other', 'seasons/s_26/charts/fa_state_v1/scopes/official/rows/r'), { l: 'QB' }));
    });
});
