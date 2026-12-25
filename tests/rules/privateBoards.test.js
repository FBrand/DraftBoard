import { describe, it, beforeAll, afterAll, beforeEach, expect } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { startFrom, oneEach } from './start.js';

/** A private board is hidden, its name and owner included, and the lists still load. */
const PROJECT = 'demo-private';
let env;

const expert = oneEach(uid => env.authenticatedContext(uid, {
    firebase: { sign_in_provider: 'google.com' }, email: `${uid}@example.com`, email_verified: true,
}).firestore());
const viewer = oneEach(() => env.authenticatedContext('anon', { firebase: { sign_in_provider: 'anonymous' } }).firestore());

const invite = { invitedBy: 'x' };
const START = {
    'email2author/dan@example.com': invite,
    'email2author/ryan@example.com': invite,
    'authors/dan': { n: 'Dan', e: 'dan@example.com' },
    'authors/ryan': { n: 'Ryan', e: 'ryan@example.com' },
    'authors/gone': { n: 'Gone', e: 'gone@example.com' },
    // The shared board from before `v` was written.
    'boards/shared': { a: null, o: null },
    'boards/open': { a: 'dan', o: 'dan', v: 'public' },
    'boards/experts': { a: 'dan', o: 'dan', v: 'expert' },
    'boards/secret': { a: 'dan', o: 'dan', v: 'private' },
    'boards/unheld': { a: 'x', o: null, v: 'private' },
    'boards/left': { a: 'gone', o: 'gone', v: 'private' },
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

const list = (db, field, value) => getDocs(query(collection(db, 'boards'), where(field, '==', value)));
const ids = async (snaps) => [...new Set((await Promise.all(snaps)).flatMap(s => s.docs.map(d => d.id)))].sort();

describe('private boards', () => {
    it('gives a viewer the public and shared ones, and no other query or read', async () => {
        const db = viewer();
        expect(await ids([list(db, 'a', null), list(db, 'v', 'public')])).toEqual(['open', 'shared']);
        await assertFails(getDocs(collection(db, 'boards')));
        await assertFails(list(db, 'v', 'expert'));
        await assertFails(list(db, 'v', 'private'));
        await assertFails(list(db, 'o', 'dan'));
        await assertFails(getDoc(doc(db, 'boards/secret')));
        await assertFails(getDoc(doc(db, 'boards/experts')));
    });

    it('gives an expert the expert, unheld and his own ones, not another’s private one', async () => {
        const db = expert('ryan');
        expect(await ids([
            list(db, 'a', null), list(db, 'v', 'public'), list(db, 'v', 'expert'),
            list(db, 'o', null), list(db, 'o', 'ryan'),
        ])).toEqual(['experts', 'open', 'shared', 'unheld']);
        await assertFails(list(db, 'o', 'dan'));
        await assertFails(getDoc(doc(db, 'boards/secret')));
    });

    it('gives an owner his private board', async () => {
        expect(await ids([list(expert('dan'), 'o', 'dan')])).toEqual(['experts', 'open', 'secret']);
    });

    it('shows a removed expert’s private board to the others', async () => {
        expect(await ids([list(expert('ryan'), 'o', 'gone')])).toEqual(['left']);
        await assertSucceeds(getDoc(doc(expert('ryan'), 'boards/left')));
        await assertFails(list(viewer(), 'o', 'gone'));
    });
});
