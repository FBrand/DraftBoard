import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';

/** A board is closed by where the writer and the show are, not by a flag. */
let env;
const dan = () => env.authenticatedContext('dan', {
    firebase: { sign_in_provider: 'google.com' }, email: 'dan@example.com', email_verified: true,
}).firestore();
const entry = (board) => setDoc(doc(dan(), `boards/${board}/entries/p1`), { r: 1 });

const seed = docs => env.withSecurityRulesDisabled(async (ctx) => {
    for (const [path, data] of Object.entries(docs)) await setDoc(doc(ctx.firestore(), path), data);
});

beforeAll(async () => {
    env = await initializeTestEnvironment({
        projectId: 'demo-frozen',
        firestore: {
            host: '127.0.0.1', port: Number(process.env.EMULATOR_HOST?.split(':')[1] ?? 8080),
            rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'),
        },
    });
});
afterAll(async () => { await env?.cleanup(); });

beforeEach(async () => {
    await env.clearFirestore();
    await seed({
        'email2author/dan@example.com': { invitedBy: 'x' },
        'authors/dan': { n: 'Dan', e: 'dan@example.com' },
        'seasons/s26': { y: 2026 },
        'seasons/s27': { y: 2027 },
        'settings/show': { s: 's26' },
        'boards/own26': { a: 'dan', o: 'dan', s: 's26' },
        'boards/own27': { a: 'dan', o: 'dan', s: 's27' },
        'boards/all26': { a: null, o: null, s: 's26' },
        'boards/all27': { a: null, o: null, s: 's27' },
        // He maintains the shared board of both years, so only the freeze decides.
        'maintainers/s26_consensus': { o: 'dan' },
        'maintainers/s27_consensus': { o: 'dan' },
    });
});

describe('a frozen board', () => {
    it('follows the show while the expert has not moved', async () => {
        await assertSucceeds(entry('own26'));
        await assertFails(entry('own27'));
        await assertSucceeds(entry('all26'));
        await assertSucceeds(entry('all27'));
    });

    it('follows the expert once they work somewhere else', async () => {
        await seed({ 'authors/dan': { n: 'Dan', e: 'dan@example.com', w: 's27' } });
        await assertFails(entry('own26'));
        await assertSucceeds(entry('own27'));
        await assertSucceeds(entry('all26'));
    });

    it('closes the shared board once the show has moved past it', async () => {
        await seed({ 'settings/show': { s: 's27' } });
        await assertFails(entry('all26'));
        await assertSucceeds(entry('all27'));
    });
});
