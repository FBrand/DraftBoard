import { it, describe, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, runTransaction, setDoc, updateDoc } from 'firebase/firestore';
import { readFileSync } from 'node:fs';

/** A new board comes with its entries in one write, or not at all. */
let env;
const as = uid => env.authenticatedContext(uid, {
    firebase: { sign_in_provider: 'google.com' }, email: `${uid}@example.com`, email_verified: true,
}).firestore();

beforeAll(async () => {
    env = await initializeTestEnvironment({
        projectId: 'demo-board-copy',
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
    await env.withSecurityRulesDisabled(async (ctx) => {
        const author = (uid) => ({ n: uid, e: `${uid}@example.com`, w: 's_26' });
        for (const [path, data] of Object.entries({
            'email2author/dan@example.com': { x: 1 },
            'email2author/ryan@example.com': { x: 1 },
            'settings/show': { s: 's_26', f: 's_26' },
            'seasons/s_26': { y: 2026 },
            'seasons/s_25': { y: 2025 },
            'authors/dan': author('dan'),
            'authors/ryan': author('ryan'),
            'boards/held': { a: 'ryan', o: 'ryan', s: 's_26', v: 'expert' },
            'boards/free': { a: 'ryan', o: null, s: 's_26', v: 'expert' },
        })) await setDoc(doc(ctx.firestore(), path), data);
    });
});

/** As the app writes it: one transaction that reads everything first. */
const make = (uid, id, board, count = 3) => {
    const db = as(uid);
    return runTransaction(db, async (tx) => {
        const refs = Array.from({ length: count }, (_, i) => doc(db, `boards/${id}/entries/p_${i}`));
        await Promise.all([tx.get(doc(db, `boards/${id}`)), ...refs.map(r => tx.get(r))]);
        if (board) tx.set(doc(db, `boards/${id}`), { l: 'x', g: 'x', ...board });
        refs.forEach((r, i) => tx.set(r, { r: 1, i }));
    });
};
const mine = { a: 'dan', o: 'dan', s: 's_26', v: 'public' };

describe('a board that comes filled', () => {
    it('is mine with a full class of entries', () => assertSucceeds(make('dan', 'n1', mine, 330)));

    it('is another expert\'s, held by nobody', () => assertSucceeds(make('dan', 'n2', { ...mine, a: 'ryan', o: null })));

    it('is not held by another', () => assertFails(make('dan', 'n3', { ...mine, a: 'ryan', o: 'ryan' })));

    it('is not a shared one', () => assertFails(make('dan', 'n4', { ...mine, a: null, o: null })));

    it('is not of another season', () => assertFails(make('dan', 'n5', { ...mine, s: 's_25' })));

    it('puts nothing into a board there is, held or free', async () => {
        await assertFails(make('dan', 'held', null));
        await assertFails(make('dan', 'free', null));
    });

    it('has no entries without a board', () => assertFails(make('dan', 'nowhere', null)));
});

describe('deleting a board: empty it and mark it', () => {
    const entry = 'boards/held/entries/p_1';
    beforeEach(() => env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), entry), { r: 1 })));
    const remove = async (uid) => {
        const db = as(uid);
        await updateDoc(doc(db, 'boards/held'), { x: true });
        await deleteDoc(doc(db, entry));
    };

    it('is for whoever holds it', () => assertSucceeds(remove('ryan')));

    it('is not for another expert', () => assertFails(remove('dan')));

    it('never deletes the record', () => assertFails(deleteDoc(doc(as('ryan'), 'boards/held'))));
});
