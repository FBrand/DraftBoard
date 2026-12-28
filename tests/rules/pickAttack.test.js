import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, updateDoc, setDoc, deleteDoc, writeBatch } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { startFrom, oneEach } from './start.js';

/** Ways round "only the lead says who was picked", several writes long. */
const PROJECT = 'demo-pick-attack';
let env;
const as = oneEach(uid => env.authenticatedContext(uid, {
    firebase: { sign_in_provider: 'google.com' }, email: `${uid}@example.com`, email_verified: true,
}).firestore());
const START = {
    'email2author/lead@example.com': { invitedBy: 'x' }, 'email2author/other@example.com': { invitedBy: 'x' },
    'seasons/s_26': { y: 2026, t: 'open' }, 'seasons/s_27': { y: 2027, t: 'open' },
    'settings/show': { s: 's_26', f: 's_26' }, 'admins/lead@example.com': { addedBy: 'x' }, 'draft_state/s_26': { o: 'lead', value: { currentPick: 4 } },
    'players/p_free': { n: 'Free', y: 2026 }, 'players/p_new': { n: 'No Year' },
    'players/p_taken': { n: 'Taken', y: 2026, k: 3, t: 'ARI' }, 'players/p_old': { n: 'Old', y: 2021, k: 30 },
};
beforeAll(async () => {
    env = await initializeTestEnvironment({ projectId: PROJECT, firestore: {
        host: '127.0.0.1', port: Number(process.env.EMULATOR_HOST?.split(':')[1] ?? 8080),
        rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') } });
});
afterAll(async () => { await env?.cleanup(); });
beforeEach(() => startFrom(PROJECT, START));
const p = (uid, id) => doc(as(uid), `players/${id}`);

describe('somebody who does not lead', () => {
    it('cannot park a pick under another year and then bring it in', async () => {
        await updateDoc(p('other', 'p_free'), { y: 2025 }).catch(() => {});
        await updateDoc(p('other', 'p_free'), { k: 4 }).catch(() => {});
        await assertFails(updateDoc(p('other', 'p_free'), { y: 2026 }));
    });
    it('cannot give a player of no year a pick and then the year', async () => {
        await updateDoc(p('other', 'p_new'), { k: 4 }).catch(() => {});
        await assertFails(updateDoc(p('other', 'p_new'), { y: 2026 }));
    });
    it('cannot take a pick away by moving it to another year', async () => {
        await assertFails(updateDoc(p('other', 'p_taken'), { y: 2025 }));
    });
    it('cannot make a picked player vanish by folding him into another', async () => {
        await assertFails(updateDoc(p('other', 'p_taken'), { g: 'p_free' }));
    });
    it('cannot take the lead by deleting the draft\'s record', async () => {
        await deleteDoc(doc(as('other'), 'draft_state/s_26')).catch(() => {});
        await setDoc(doc(as('other'), 'draft_state/s_26'), { o: 'other' }).catch(() => {});
        await assertFails(updateDoc(p('other', 'p_free'), { k: 4 }));
    });
});

describe('what must go on working', () => {
    const many = (uid, n, patch) => { const db = as(uid), b = writeBatch(db); for (let i = 0; i < n; i += 1) b.set(doc(db, `players/p_${i}`), { n: `P${i}`, y: 2026, z: ['s_26'], ...patch(i) }, { merge: true }); return b.commit(); };
    it('the lead loads a whole draft in one write, and clears it', async () => {
        await assertSucceeds(many('lead', 400, i => ({ k: i + 1, d: 1, t: 'KC', u: false })));
        await assertSucceeds(many('lead', 400, () => ({ k: null, d: null, t: null, u: null })));
    });
    it('any expert imports a roster with many picked players on it, picks untouched', async () => {
        await assertSucceeds(many('lead', 90, i => ({ k: i + 1 })));
        await assertSucceeds(many('other', 90, () => ({ t: 'KC', v: 'LV', d: 2, u: false })));
    });
    it('any expert clears a whole scrapped draft while nobody leads', async () => {
        await assertSucceeds(many('lead', 260, i => ({ k: i + 1 })));
        await assertSucceeds(updateDoc(doc(as('lead'), 'draft_state/s_26'), { o: null }));
        // Released, the picks stay (SPEC 6): they go with a scrapped season only.
        await assertFails(many('other', 260, () => ({ k: null, d: null, t: null, u: null })));
        await assertSucceeds(updateDoc(doc(as('lead'), 'seasons/s_26'), { t: 'scrapped' }));
        await assertSucceeds(many('other', 260, () => ({ k: null, d: null, t: null, u: null })));
    });
    it('any expert gives a prospect his class year, and corrects an old pick', async () => {
        await assertSucceeds(updateDoc(p('other', 'p_new'), { y: 2026 }));
        await assertSucceeds(updateDoc(p('other', 'p_free'), { y: 2027 }));
        await assertSucceeds(updateDoc(p('other', 'p_old'), { k: 31, y: 2020 }));
    });
    it('once the show has moved on, last year\'s picks can be corrected', async () => {
        await assertFails(updateDoc(doc(as('other'), 'settings/show'), { s: 's_27' }));
        await assertSucceeds(updateDoc(doc(as('lead'), 'settings/show'), { s: 's_27' }));
        await assertSucceeds(updateDoc(p('other', 'p_taken'), { k: 5 }));
    });
});
