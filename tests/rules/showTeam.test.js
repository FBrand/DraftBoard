import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { readFileSync } from 'node:fs';

/** The show's team is an admin's to set; the rest of the app's settings is any expert's. */
let env;
const signedIn = uid => env.authenticatedContext(uid, {
    firebase: { sign_in_provider: 'google.com' }, email: `${uid}@example.com`, email_verified: true,
}).firestore();
const app = uid => doc(signedIn(uid), 'settings/app');

beforeAll(async () => {
    env = await initializeTestEnvironment({
        projectId: 'demo-show-team',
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
        for (const uid of ['dan', 'boss']) await setDoc(doc(db, `email2author/${uid}@example.com`), { invitedBy: 'seed' });
        await setDoc(doc(db, 'admins/boss@example.com'), { addedBy: 'seed' });
    });
});

const stored = data => env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'settings/app'), data));

describe('the show\'s team', () => {
    it('is set, changed and removed by an admin', async () => {
        await assertSucceeds(setDoc(app('boss'), { session_team_v1: 'KC' }));
        await assertSucceeds(setDoc(app('boss'), { session_team_v1: 'BUF' }, { merge: true }));
        await assertSucceeds(deleteDoc(app('boss')));
    });

    it('is not set, changed or removed by another expert', async () => {
        await assertFails(setDoc(app('dan'), { session_team_v1: 'KC' }));
        await stored({ session_team_v1: 'KC', other: '1' });
        await assertFails(setDoc(app('dan'), { session_team_v1: 'BUF' }, { merge: true }));
        await assertFails(setDoc(app('dan'), { other: '2' }));
        await assertFails(deleteDoc(app('dan')));
    });

    it('leaves the other settings to any expert, before and after it is set', async () => {
        await assertSucceeds(setDoc(app('dan'), { other: '1' }));
        await stored({ session_team_v1: 'KC', other: '1' });
        await assertSucceeds(setDoc(app('dan'), { other: '2' }, { merge: true }));
    });
});
