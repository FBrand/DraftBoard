import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, updateDoc, setDoc, deleteDoc, writeBatch, getDoc, getDocs, collection } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { startFrom, oneEach } from './start.js';

/** Ways to become an admin, to leave nobody in charge, and what must go on working. */
const PROJECT = 'demo-admin-attack';
let env;
const token = (uid, extra = {}) => ({ firebase: { sign_in_provider: 'google.com' }, email: `${uid}@example.com`, email_verified: true, ...extra });
const as = oneEach(uid => env.authenticatedContext(uid, token(uid)).firestore());
const viewer = oneEach(() => env.authenticatedContext('anon', { firebase: { sign_in_provider: 'anonymous' } }).firestore());
const START = {
    'email2author/boss@example.com': { invitedBy: 'x' }, 'email2author/second@example.com': { invitedBy: 'x' }, 'email2author/plain@example.com': { invitedBy: 'x' }, 'email2author/fresh@example.com': { invitedBy: 'x' },
    'admins/boss@example.com': { addedBy: 'x' }, 'admins/second@example.com': { addedBy: 'x' }, 'admins/gone@example.com': { addedBy: 'x' },
    'authors/boss': { n: 'Boss', e: 'boss@example.com' }, 'authors/plain': { n: 'Plain', e: 'plain@example.com', w: 's_1' }, 'authors/gone': { n: 'Gone', e: 'gone@example.com', x: true },
    'seasons/s_1': { y: 2026, t: 'open' }, 'seasons/s_2': { y: 2027, t: 'open' }, 'settings/show': { s: 's_1' }, 'draft_state/s_1': { o: 'plain', value: { currentPick: 4 } },
};
beforeAll(async () => {
    env = await initializeTestEnvironment({ projectId: PROJECT, firestore: {
        host: '127.0.0.1', port: Number(process.env.EMULATOR_HOST?.split(':')[1] ?? 8080),
        rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') } });
});
afterAll(async () => { await env?.cleanup(); });
beforeEach(() => startFrom(PROJECT, START));

describe('nobody gets in by the back door', () => {
    it('an expert cannot make himself an admin beside something he may do', async () => {
        const db = as('plain'), b = writeBatch(db);
        b.set(doc(db, 'admins/plain@example.com'), { addedBy: 'plain@example.com' });
        b.update(doc(db, 'authors/plain'), { w: 's_2' });
        await assertFails(b.commit());
    });
    it('an admin entry without an invite is worth nothing', async () => {
        await assertFails(setDoc(doc(as('gone'), 'email2author/gone@example.com'), { invitedBy: 'gone@example.com' }));
        await assertFails(setDoc(doc(as('gone'), 'admins/plain@example.com'), { addedBy: 'gone' }));
        await assertFails(updateDoc(doc(as('gone'), 'authors/gone'), { x: false }));
    });
    it('another sign-in under an admin\'s address is refused', async () => {
        const db = env.authenticatedContext('fake', token('boss', { firebase: { sign_in_provider: 'password' } })).firestore();
        await assertFails(setDoc(doc(db, 'email2author/friend@example.com'), { invitedBy: 'boss@example.com' }));
        const unverified = env.authenticatedContext('fake2', token('boss', { email_verified: false })).firestore();
        await assertFails(deleteDoc(doc(unverified, 'admins/second@example.com')));
    });
    it('a viewer reads neither list', async () => {
        await assertFails(getDocs(collection(viewer(), 'admins')));
        await assertFails(getDocs(collection(viewer(), 'email2author')));
    });
});

describe('somebody always stays in charge', () => {
    it('two admins removing each other at once leave one', async () => {
        await Promise.allSettled([
            deleteDoc(doc(as('boss'), 'admins/second@example.com')), deleteDoc(doc(as('second'), 'admins/boss@example.com')),
        ]);
        let left;
        await env.withSecurityRulesDisabled(async (ctx) => { left = (await getDocs(collection(ctx.firestore(), 'admins'))).docs.map(d => d.id); });
        expect(left.filter(id => id !== 'gone@example.com').length).toBeGreaterThan(0);
    });
    it('an admin cannot go together with another in one write', async () => {
        const db = as('boss'), b = writeBatch(db);
        b.delete(doc(db, 'admins/second@example.com')); b.delete(doc(db, 'admins/boss@example.com'));
        await assertFails(b.commit());
    });
});

describe('what must go on working', () => {
    it('an invited person signs in for the first time', async () => {
        await assertSucceeds(getDoc(doc(as('fresh'), 'email2author/fresh@example.com')));
        await assertSucceeds(setDoc(doc(as('fresh'), 'author_names/fresh'), { n: 'Fresh' }));
        await assertSucceeds(setDoc(doc(as('fresh'), 'authors/fresh'), { n: 'Fresh', e: 'fresh@example.com', c: 'now', w: 's_1' }));
    });
    it('an expert changes their own name and season', async () => {
        await assertSucceeds(updateDoc(doc(as('plain'), 'authors/plain'), { w: 's_2', n: 'Plainer' }));
    });
    it('an admin removes an expert, brings them back, and they are no admin then', async () => {
        const db = as('boss'), b = writeBatch(db);
        b.delete(doc(db, 'email2author/second@example.com')); b.delete(doc(db, 'admins/second@example.com'));
        await assertSucceeds(b.commit());
        await assertSucceeds(setDoc(doc(db, 'email2author/second@example.com'), { invitedBy: 'boss@example.com' }));
        await assertFails(setDoc(doc(as('second'), 'email2author/friend@example.com'), { invitedBy: 'second@example.com' }));
    });
    it('an admin removes somebody who is no admin, in the same one write', async () => {
        const db = as('boss'), b = writeBatch(db);
        b.delete(doc(db, 'email2author/plain@example.com')); b.delete(doc(db, 'admins/plain@example.com'));
        await assertSucceeds(b.commit());
        await assertSucceeds(updateDoc(doc(db, 'authors/plain'), { x: true }));
    });
});

describe('which season the show is in', () => {
    const at = (who, path) => doc(as(who), path);
    it('is moved, made and removed by an admin only', async () => {
        await assertFails(updateDoc(at('plain', 'settings/show'), { s: 's_2' }));
        await assertFails(setDoc(at('plain', 'settings/show'), { s: 's_2' }));
        await assertFails(deleteDoc(at('plain', 'settings/show')));
        await assertSucceeds(updateDoc(at('boss', 'settings/show'), { s: 's_2' }));
        await assertSucceeds(setDoc(at('plain', 'settings/app'), { x: 1 }));
    });
    it('cannot be shifted through the season itself', async () => {
        await assertFails(updateDoc(at('plain', 'seasons/s_1'), { y: 2030 }));
        await assertFails(updateDoc(at('plain', 'seasons/s_1'), { t: 'scrapped' }));
        await assertFails(deleteDoc(at('plain', 'seasons/s_1')));
        await assertSucceeds(updateDoc(at('boss', 'seasons/s_1'), { y: 2030 }));
        await assertSucceeds(updateDoc(at('boss', 'seasons/s_1'), { t: 'scrapped' }));
    });
    it('leaves experts their seasons: making one, changing it, scrapping one the show is not in', async () => {
        await assertSucceeds(setDoc(at('plain', 'seasons/s_3'), { y: 2028, t: 'open' }));
        await assertSucceeds(updateDoc(at('plain', 'seasons/s_1'), { m: true }));
        await assertSucceeds(setDoc(at('plain', 'seasons/s_2/members/all'), { plain: false }));
        await assertSucceeds(updateDoc(at('plain', 'seasons/s_2'), { t: 'scrapped' }));
        await assertSucceeds(updateDoc(at('plain', 'seasons/s_2'), { t: 'open' }));
    });
});
