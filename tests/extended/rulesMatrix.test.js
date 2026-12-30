import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { readFileSync } from 'node:fs';

/** Who may read and write what: every kind of person against every collection. */
const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
let env;

const google = (uid, verified = true) => env.authenticatedContext(uid, {
    firebase: { sign_in_provider: 'google.com' }, email: `${uid}@example.com`, email_verified: verified,
}).firestore();

/** None of these is an expert, whatever they own or were once. */
const OUTSIDERS = {
    'nobody signed in': () => env.unauthenticatedContext().firestore(),
    'an anonymous viewer': () => env.authenticatedContext('anon', { firebase: { sign_in_provider: 'anonymous' } }).firestore(),
    'a Google user not invited': () => google('eve'),
    'an invited address not verified': () => google('dan', false),
    'an expert whose invitation was withdrawn': () => google('gone'),
    'an invited address with a password sign-in': () => env.authenticatedContext('dan', {
        firebase: { sign_in_provider: 'password' }, email: 'dan@example.com', email_verified: true,
    }).firestore(),
};

const author = uid => ({ n: uid, e: `${uid}@example.com`, w: 's_26' });
const SEED = {
    'email2author/dan@example.com': { invitedBy: 'amy@example.com' },
    'email2author/ryan@example.com': { invitedBy: 'amy@example.com' },
    'email2author/amy@example.com': { invitedBy: 'amy@example.com' },
    'admins/amy@example.com': { addedBy: 'amy@example.com' },
    'authors/dan': author('dan'), 'authors/ryan': author('ryan'), 'authors/gone': author('gone'),
    'authors/ryan/drafts/s_26': { x: 1 }, 'authors/gone/drafts/s_26': { x: 1 },
    'author_names/ryan': { n: 'Ryan' },
    'settings/show': { s: 's_26', f: 's_26' }, 'settings/app': { a: 1 },
    'seasons/s_26': { y: 2026 },
    'seasons/s_26/stages/b1': { x: 1 }, 'seasons/s_26/setup/m1': { x: 1 },
    'seasons/s_26/members/all': { dan: true, ryan: true },
    'seasons/s_26/prospect_hidden/k1': { x: 1 },
    'seasons/s_26/chart_access/rosterState_ryan': { v: 'private', o: 'ryan' },
    'seasons/s_26/charts/rosterState/scopes/ryan/rows/r1': { x: 1 },
    'seasons/s_26/charts/rosterState/scopes/official/rows/r1': { x: 1 },
    'boards/private': { a: 'ryan', o: 'ryan', s: 's_26', v: 'private' },
    'boards/expert': { a: 'ryan', o: 'ryan', s: 's_26', v: 'expert' },
    'boards/public': { a: 'ryan', o: 'ryan', s: 's_26', v: 'public' },
    'boards/shared': { a: null, o: null, s: 's_26', v: 'public' },
    'boards/gones': { a: 'gone', o: 'gone', s: 's_26', v: 'public' },
    'boards/private/entries/p1': { r: 1 }, 'boards/expert/entries/p1': { r: 1 },
    'boards/public/entries/p1': { r: 1 }, 'boards/shared/entries/p1': { r: 1 },
    'boards/gones/entries/p1': { r: 1 },
    'players/p1': { n: 'One' },
    'evaluations/p1/remarks/ryan': { x: 1 },
    'maintainers/s_26_consensus': { o: 'ryan' },
    'draft_state/s_26': { o: 'ryan' },
};

/** One document that exists and one that does not, for each place in the rules. */
const PLACES = {
    email2author: ['email2author/ryan@example.com', 'email2author/new@example.com'],
    admins: ['admins/amy@example.com', 'admins/new@example.com'],
    players: ['players/p1', 'players/new'],
    author_names: ['author_names/ryan', 'author_names/new'],
    authors: ['authors/ryan', 'authors/new'],
    drafts: ['authors/ryan/drafts/s_26', 'authors/ryan/drafts/new'],
    settings: ['settings/app', 'settings/new'],
    seasons: ['seasons/s_26', 'seasons/new'],
    stages: ['seasons/s_26/stages/b1', 'seasons/s_26/stages/new'],
    setup: ['seasons/s_26/setup/m1', 'seasons/s_26/setup/new'],
    members: ['seasons/s_26/members/all', 'seasons/s_26/members/new'],
    prospect_hidden: ['seasons/s_26/prospect_hidden/k1', 'seasons/s_26/prospect_hidden/new'],
    chart_access: ['seasons/s_26/chart_access/rosterState_ryan', 'seasons/s_26/chart_access/new'],
    charts: ['seasons/s_26/charts/rosterState/scopes/official/rows/r1', 'seasons/s_26/charts/rosterState/scopes/ryan/rows/new'],
    boards: ['boards/public', 'boards/new'],
    entries: ['boards/shared/entries/p1', 'boards/public/entries/new'],
    remarks: ['evaluations/p1/remarks/ryan', 'evaluations/p1/remarks/new'],
    maintainers: ['maintainers/s_26_consensus', 'maintainers/new'],
    draft_state: ['draft_state/s_26', 'draft_state/new'],
    anywhere_else: ['unknown/x', 'unknown/new'],
};

beforeAll(async () => {
    env = await initializeTestEnvironment({
        projectId: 'demo-rules-matrix',
        firestore: { host: '127.0.0.1', port: Number(process.env.EMULATOR_HOST?.split(':')[1] ?? 8080), rules },
    });
});
afterAll(async () => { await env?.cleanup(); });
beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (ctx) => {
        for (const [path, data] of Object.entries(SEED)) await setDoc(doc(ctx.firestore(), path), data);
    });
});

it('covers every place the rules name', () => {
    const named = [...rules.matchAll(/^\s*match \/(?:seasons\/\{[^}]+\}\/)?([a-z0-9_]+)/gim)].map(m => m[1])
        .filter(n => n !== 'databases');
    // evaluations/{player}/remarks and charts/{stage}/scopes are listed by their last collection.
    const listed = new Set([...Object.keys(PLACES), 'evaluations']);
    expect(named.filter(n => !listed.has(n))).toEqual([]);
});

describe.each(Object.entries(OUTSIDERS))('%s writes nothing', (_who, as) => {
    it.each(Object.entries(PLACES))('%s', async (_place, [there, missing]) => {
        const db = as();
        await assertFails(setDoc(doc(db, missing), { x: 1 }));
        await assertFails(updateDoc(doc(db, there), { x: 2 }));
        await assertFails(deleteDoc(doc(db, there)));
    });

    it('not even to their own names', async () => {
        const db = as();
        await assertFails(updateDoc(doc(db, 'boards/gones'), { l: 'mine' }));
        await assertFails(setDoc(doc(db, 'boards/gones/entries/p2'), { r: 1 }));
        await assertFails(setDoc(doc(db, 'authors/gone/drafts/s_26'), { x: 2 }));
        await assertFails(setDoc(doc(db, 'evaluations/p1/remarks/gone'), { x: 2 }));
    });
});

const PUBLIC = [
    'players/p1', 'author_names/ryan', 'settings/show', 'seasons/s_26', 'seasons/s_26/stages/b1',
    'seasons/s_26/setup/m1', 'seasons/s_26/prospect_hidden/k1', 'boards/public', 'boards/public/entries/p1',
    'boards/shared/entries/p1', 'seasons/s_26/charts/rosterState/scopes/official/rows/r1',
    'evaluations/p1/remarks/ryan', 'maintainers/s_26_consensus', 'draft_state/s_26',
];
const HIDDEN = [
    'email2author/ryan@example.com', 'admins/amy@example.com', 'authors/ryan', 'authors/ryan/drafts/s_26',
    'seasons/s_26/members/all', 'boards/private', 'boards/expert', 'boards/private/entries/p1',
    'boards/expert/entries/p1', 'seasons/s_26/chart_access/rosterState_ryan',
    'seasons/s_26/charts/rosterState/scopes/ryan/rows/r1', 'unknown/x',
];

describe.each(Object.entries(OUTSIDERS))('%s reading', (_who, as) => {
    it.each(PUBLIC)('sees %s', path => assertSucceeds(getDoc(doc(as(), path))));
    it.each(HIDDEN)('does not see %s', path => assertFails(getDoc(doc(as(), path))));
});

describe('an expert and another expert\'s own things', () => {
    it.each([
        'boards/private', 'boards/private/entries/p1', 'authors/ryan/drafts/s_26',
        'seasons/s_26/charts/rosterState/scopes/ryan/rows/r1', 'seasons/s_26/chart_access/rosterState_ryan',
    ])('does not read %s', path => assertFails(getDoc(doc(google('dan'), path))));

    it.each([
        'boards/expert', 'boards/public/entries/p1', 'authors/ryan/drafts/s_26', 'authors/ryan', 'author_names/ryan',
        'evaluations/p1/remarks/ryan', 'seasons/s_26/chart_access/rosterState_ryan',
        'seasons/s_26/charts/rosterState/scopes/ryan/rows/r1',
    ])('does not change %s', path => assertFails(updateDoc(doc(google('dan'), path), { x: 2 })));

    it.each(['boards/public', 'players/p1', 'author_names/ryan', 'authors/ryan', 'maintainers/s_26_consensus', 'draft_state/s_26'])(
        'does not delete %s', path => assertFails(deleteDoc(doc(google('dan'), path))));

    it.each(['maintainers/s_26_consensus', 'draft_state/s_26'])('does not take %s from its holder', path =>
        assertFails(updateDoc(doc(google('dan'), path), { o: 'dan' })));
});

describe('what only an admin does', () => {
    const invite = db => setDoc(doc(db, 'email2author/new@example.com'), { invitedBy: 'amy@example.com' });

    it('invites', async () => {
        await assertFails(invite(google('dan')));
        await assertSucceeds(invite(google('amy')));
    });

    it('withdraws an invitation, but not their own', async () => {
        await assertFails(deleteDoc(doc(google('dan'), 'email2author/ryan@example.com')));
        await assertSucceeds(deleteDoc(doc(google('amy'), 'email2author/ryan@example.com')));
        await assertFails(deleteDoc(doc(google('amy'), 'email2author/amy@example.com')));
        await assertFails(deleteDoc(doc(google('amy'), 'admins/amy@example.com')));
    });

    it('says which season the show is in, and removes a season', async () => {
        await assertFails(updateDoc(doc(google('dan'), 'settings/show'), { s: 's_25' }));
        await assertFails(deleteDoc(doc(google('dan'), 'seasons/s_26')));
        await assertSucceeds(updateDoc(doc(google('amy'), 'settings/show'), { f: 's_26' }));
    });
});
