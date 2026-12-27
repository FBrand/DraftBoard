/**
 * Talking to the Firestore emulator from a test.
 *
 * The point of these is to let a test assert what is IN THE DATABASE, which
 * the suite has never been able to do. Running anonymously, every write it
 * made was absorbed by the local overlay — by design, that is what lets a
 * viewer mock along — so a test could watch a change appear on screen and
 * learn nothing about whether it had reached the shared store. A rule
 * refusing a write and a rule accepting it looked identical.
 *
 * Reading back through `doc()` is the difference. It goes to the emulator
 * over REST with the owner token, which bypasses rules, so it sees exactly
 * what is stored and nothing the browser believes.
 */
import { readFileSync } from 'node:fs';
import { smallClass } from '../support/smallClass.js';

const HOST = process.env.EMULATOR_HOST ?? '127.0.0.1:8080';
// One project per worker, matching what tests/support/serve.mjs serves it.
const PROJECT = `demo-w${process.env.TEST_PARALLEL_INDEX ?? 0}`;

const DOCS = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;

/** The emulator's rules bypass. Not a secret, and only reachable locally. */
const OWNER = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

/** Whether anything is listening. A reachable port is all this proves. */
export async function emulatorUp() {
    try {
        const res = await fetch(`http://${HOST}/`, { signal: AbortSignal.timeout(2000) });
        return res.status > 0;
    } catch {
        return false;
    }
}

/** Empties this worker's project, subcollections included. */
async function wipe() {
    const url = `http://${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`;
    let a = await fetch(url, { method: 'DELETE' });
    // 409: a write of the last test's pages is still being applied.
    for (let again = 1; a.status === 409 && again <= 5; again += 1) {
        console.log(`Firestore emulator wipe refused (409), trying again: ${again}`);
        await new Promise(r => setTimeout(r, 500));
        a = await fetch(url, { method: 'DELETE' });
    }
    if (!a.ok) throw new Error(`Firestore emulator wipe failed (HTTP ${a.status})`);
}

let shipped = null;
let ruled = false;

/**
 * This worker's project as the seeder leaves it, with a small class.
 *
 * Before every test, so none of them inherits what another left, and none has
 * to put anything back.
 */
export async function reseed() {
    if (!ruled) {
        const rules = await fetch(`http://${HOST}/emulator/v1/projects/${PROJECT}:securityRules`, {
            method: 'PUT',
            headers: OWNER,
            body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: readFileSync('firestore.rules', 'utf8') }] } }),
        });
        if (!rules.ok) throw new Error(`Loading the rules failed (HTTP ${rules.status}): ${await rules.text()}`);
        ruled = true;
    }
    shipped ??= Object.entries(smallClass(JSON.parse(readFileSync('public/seed-snapshot.json', 'utf8')).collections))
        .flatMap(([path, docs]) => Object.entries(docs).map(([id, fields]) => [`${path}/${id}`, fields]));
    await wipe();
    // Side by side takes half as long, and no page is open yet to see them arrive apart.
    const parts = [];
    for (let i = 0; i < shipped.length; i += 100) parts.push(putAll(shipped.slice(i, i + 100)));
    await Promise.all(parts);
}

/** One stored document, as plain values. Null when it is not there. */
export async function doc(path) {
    const res = await fetch(`${DOCS}/${path}`, { headers: OWNER });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Reading ${path} failed (HTTP ${res.status})`);
    return plain((await res.json()).fields);
}

/** Every document in a collection, keyed by id. */
export async function collection(path) {
    const out = {};
    let token = '';
    do {
        const res = await fetch(`${DOCS}/${path}?pageSize=300${token ? `&pageToken=${token}` : ''}`, { headers: OWNER });
        if (!res.ok) throw new Error(`Listing ${path} failed (HTTP ${res.status})`);
        const body = await res.json();
        (body.documents ?? []).forEach(d => { out[d.name.split('/').pop()] = plain(d.fields); });
        token = body.nextPageToken ?? '';
    } while (token);
    return out;
}

/** Writes a document, bypassing rules. For arranging a test's preconditions. */
export const put = (path, fields) => putAll([[path, fields]]);

/** Writes many at once, so an open page hears of them together. */
export async function putAll(docs) {
    for (let i = 0; i < docs.length; i += 400) {
        const body = JSON.stringify({
            writes: docs.slice(i, i + 400).map(([path, fields]) => ({
                update: { name: `projects/${PROJECT}/databases/(default)/documents/${path}`, fields: encode(fields) },
            })),
        });
        const send = () => fetch(`${DOCS}:commit`, { method: 'POST', headers: OWNER, body });
        let res = await send();
        // The app may be writing the same documents; the emulator then gives up on one.
        for (let tries = 0; res.status === 409 && tries < 5; tries += 1) res = await send();
        if (!res.ok) throw new Error(`Writing ${docs[i][0]} failed (HTTP ${res.status}): ${(await res.text()).slice(0, 200)}`);
    }
}

/**
 * Makes an email an expert.
 *
 * `isExpert()` is a google.com provider, a verified email, and a row here —
 * see firestore.rules. The row is what the harness cannot get any other way:
 * creating one demands the caller name themselves as the inviter, so the
 * first expert on an empty project can only ever be written from outside.
 */
export async function inviteExpert(email) {
    await put(`email2author/${email.toLowerCase()}`, { invitedBy: 'test-harness', invitedAt: new Date().toISOString() });
}

/**
 * Signs the page in as an expert, through the hook the emulator build
 * exposes. Returns the uid, which is also the author id.
 */
export async function signInAsExpert(page, email) {
    await inviteExpert(email);
    // The hook is installed by connect(), which is lazy — so it exists only
    // once something has actually read Firestore. A test that signs in right
    // after the tab bar appears got "__testSignIn is not a function", while one
    // that happened to open a board first did not. Waiting for it here means no
    // caller has to know that, or to touch a collection it does not care about
    // to make signing in work.
    await page.waitForFunction(() => typeof globalThis.__testSignIn === 'function', null, { timeout: 30_000 });
    const who = await page.evaluate(
        (e) => globalThis.__testSignIn({ email: e }),
        email,
    );
    return who;
}

// --- value encoding, the same shape the seeder uses -------------------------

export function encode(obj) {
    const fields = {};
    Object.entries(obj ?? {}).forEach(([k, v]) => { fields[k] = value(v); });
    return fields;
}

function value(v) {
    if (v === null || v === undefined) return { nullValue: null };
    if (typeof v === 'boolean') return { booleanValue: v };
    if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    if (typeof v === 'string') return { stringValue: v };
    // Array.from rather than map: a sparse array's holes must become nulls
    // rather than being skipped. See the seeder for what that cost once.
    if (Array.isArray(v)) return { arrayValue: { values: Array.from(v, value) } };
    return { mapValue: { fields: encode(v) } };
}

function plain(fields) {
    const out = {};
    Object.entries(fields ?? {}).forEach(([k, v]) => { out[k] = unwrap(v); });
    return out;
}

function unwrap(v) {
    if (!v || typeof v !== 'object') return v;
    if ('nullValue' in v) return null;
    if ('booleanValue' in v) return v.booleanValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return v.doubleValue;
    if ('stringValue' in v) return v.stringValue;
    if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(unwrap);
    if ('mapValue' in v) return plain(v.mapValue.fields);
    return v;
}

/**
 * Every document in a collection group, wherever it sits, as
 * `{ path, id, fields }`.
 *
 * Remarks live at `evaluations/{playerId}/remarks/{voiceId}`, so asking "did
 * this person's remark land" means looking under a player id the test does not
 * know in advance. A collection-group query answers it without one, and the
 * ids that come back are themselves the assertion: a remark keyed by a uid is
 * a remark attributed to a person.
 */
export async function collectionGroup(collectionId) {
    const res = await fetch(`${DOCS}:runQuery`, {
        method: 'POST',
        headers: { ...OWNER, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            structuredQuery: { from: [{ collectionId, allDescendants: true }] },
        }),
    });
    if (!res.ok) throw new Error(`Querying group ${collectionId} failed (HTTP ${res.status})`);
    return (await res.json())
        .filter(r => r.document)
        .map(r => ({
            path: r.document.name.split('/documents/')[1],
            id: r.document.name.split('/').pop(),
            fields: plain(r.document.fields),
        }));
}

/** Deletes a document, bypassing rules. For clearing a test's leftovers. */
export async function remove(path) {
    const res = await fetch(`${DOCS}:commit`, {
        method: 'POST',
        headers: OWNER,
        body: JSON.stringify({
            writes: [{ delete: `projects/${PROJECT}/databases/(default)/documents/${path}` }],
        }),
    });
    if (!res.ok) throw new Error(`Deleting ${path} failed (HTTP ${res.status})`);
}

/**
 * Puts a board back to orphaned — an author, and nobody holding it.
 *
 * This suite WRITES to the project it reads, so a claim made by one test is
 * still there for the next run: the ownership test passed once, then failed
 * against the state it had itself created, and the remark test failed behind
 * it for a reason that had nothing to do with remarks. Tests that need a
 * precondition arrange it, rather than inheriting whatever the last run left.
 */
export async function orphanBoard(id) {
    const board = await doc(`boards/${id}`);
    if (!board) throw new Error(`No board ${id} — seed the emulator`);
    await put(`boards/${id}`, { ...board, o: null });
}

/** Changes some fields of a stored document and leaves the rest. */
export const patch = async (path, fields) => put(path, { ...(await doc(path)), ...fields });
