import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, setDoc, updateDoc } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { startFrom, oneEach } from './start.js';

/** One holder each for the shared board and each official chart; only he writes them. */
const PROJECT = 'demo-maintainers';
let env;

const expert = oneEach(uid => env.authenticatedContext(uid, {
    firebase: { sign_in_provider: 'google.com' }, email: `${uid}@example.com`, email_verified: true,
}).firestore());

const invite = { invitedBy: 'x' };
const START = {
    'email2author/dan@example.com': invite,
    'email2author/ryan@example.com': invite,
    'email2author/boss@example.com': invite,
    'admins/boss@example.com': { addedBy: 'x' },
    'authors/dan': { n: 'Dan', e: 'dan@example.com' },
    'authors/gone': { n: 'Gone', e: 'gone@example.com' },
    'seasons/s_1': { y: 2026, t: 'current' },
    'boards/shared': { a: null, o: null, s: 's_1' },
    'maintainers/s_1_consensus': { o: 'dan' },
    'maintainers/s_1_rosterState': { o: 'dan' },
    'maintainers/s_1_fa_state_v1': { o: 'gone' },
};

beforeAll(async () => {
    env = await initializeTestEnvironment({
        projectId: PROJECT,
        firestore: {
            host: '127.0.0.1',
            port: Number(process.env.EMULATOR_HOST?.split(':')[1] ?? 8080),
            rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'),
        },
    });
});
afterAll(async () => { await env?.cleanup(); });
beforeEach(() => startFrom(PROJECT, START));

const entry = uid => doc(expert(uid), 'boards/shared/entries/p_1');
const official = (uid, stage = 'rosterState') => doc(expert(uid), `seasons/s_1/charts/${stage}/scopes/official/rows/qb`);
const role = (uid, key) => doc(expert(uid), `maintainers/s_1_${key}`);

describe('the maintainer', () => {
    it('alone writes the shared board and his official chart', async () => {
        await assertSucceeds(setDoc(entry('dan'), { r: 1 }));
        await assertFails(setDoc(entry('ryan'), { r: 2 }));
        await assertSucceeds(setDoc(official('dan'), { l: 'QB' }));
        await assertFails(setDoc(official('ryan'), { l: 'RB' }));
        await assertFails(deleteDoc(official('ryan')));
    });

    it('is needed: unheld, nothing is published, though anybody may clear a chart', async () => {
        await env.withSecurityRulesDisabled(async (ctx) => {
            await setDoc(doc(ctx.firestore(), 'maintainers/s_1_consensus'), { o: null });
            await setDoc(doc(ctx.firestore(), 'seasons/s_1/charts/rosterState/scopes/official/rows/qb'), { l: 'QB' });
            await setDoc(doc(ctx.firestore(), 'maintainers/s_1_rosterState'), { o: null });
        });
        await assertFails(setDoc(entry('dan'), { r: 1 }));
        await assertFails(setDoc(official('dan'), { l: 'QB' }));
        // Removing it goes with a scrapped season, not with an unheld role.
        await assertFails(deleteDoc(official('ryan')));
        await env.withSecurityRulesDisabled(async (ctx) => {
            await setDoc(doc(ctx.firestore(), 'seasons/s_1'), { y: 2026, t: 'scrapped' });
        });
        await assertSucceeds(deleteDoc(official('ryan')));
    });

    it('cannot be displaced, and hands over by releasing', async () => {
        await assertFails(updateDoc(role('ryan', 'consensus'), { o: 'ryan' }));
        await assertFails(updateDoc(role('ryan', 'consensus'), { o: null }));
        await assertSucceeds(updateDoc(role('dan', 'consensus'), { o: null }));
        await assertSucceeds(updateDoc(role('ryan', 'consensus'), { o: 'ryan' }));
    });

    it('is replaced once removed, and released by an admin when away', async () => {
        await assertSucceeds(updateDoc(role('ryan', 'fa_state_v1'), { o: 'ryan' }));
        await assertFails(updateDoc(role('boss', 'consensus'), { o: 'boss' }));
        await assertSucceeds(updateDoc(role('boss', 'consensus'), { o: null }));
    });

    it('is claimed only for oneself', async () => {
        await assertFails(setDoc(role('ryan', 'new'), { o: 'dan' }));
        await assertSucceeds(setDoc(role('ryan', 'new'), { o: 'ryan' }));
    });
});
