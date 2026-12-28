import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import { readFileSync } from 'node:fs';

/** An expert's own draft is theirs alone, to read as well as to write. */
let env;
const signedIn = (uid, provider = 'google.com') => env.authenticatedContext(uid, {
    firebase: { sign_in_provider: provider }, email: `${uid}@example.com`, email_verified: true,
}).firestore();
const DRAFT = 'authors/dan/drafts/s1';

beforeAll(async () => {
    env = await initializeTestEnvironment({
        projectId: 'demo-own-draft',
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
        const db = ctx.firestore();
        for (const uid of ['dan', 'ryan']) await setDoc(doc(db, `email2author/${uid}@example.com`), { invitedBy: 'seed' });
        await setDoc(doc(db, DRAFT), { on: true, currentPick: 4 });
    });
});

describe('an own draft', () => {
    it('is read, listed, written and removed by the expert it belongs to', async () => {
        const db = signedIn('dan');
        await assertSucceeds(getDoc(doc(db, DRAFT)));
        await assertSucceeds(getDocs(collection(db, 'authors/dan/drafts')));
        await assertSucceeds(setDoc(doc(db, DRAFT), { on: true, currentPick: 5 }));
        await assertSucceeds(setDoc(doc(db, 'authors/dan/drafts/s2'), { on: false }));
        await assertSucceeds(deleteDoc(doc(db, DRAFT)));
        await assertSucceeds(deleteDoc(doc(db, 'authors/dan/drafts/none')));
    });

    it.each([
        ['another expert', () => signedIn('ryan')],
        ['somebody not invited', () => signedIn('eve')],
        ['a viewer', () => signedIn('dan', 'anonymous')],
        ['a stranger', () => env.unauthenticatedContext().firestore()],
    ])('is closed to %s', async (_, who) => {
        const db = who();
        await assertFails(getDoc(doc(db, DRAFT)));
        await assertFails(getDocs(collection(db, 'authors/dan/drafts')));
        await assertFails(setDoc(doc(db, DRAFT), { on: false }));
        await assertFails(deleteDoc(doc(db, DRAFT)));
    });
});
