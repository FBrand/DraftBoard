/**
 * Puts a folder of data files into Firestore, once, from outside the app.
 *
 * The app does not do this any more and must not. Auto-seeding is a
 * single-user affordance: on localStorage it is how the thing bootstraps, and
 * it is correct. Against a shared database it is every client, unbidden,
 * trying to write a season from files it happens to ship with — refused for a
 * viewer, kept locally anyway, and the result is each browser holding a
 * private copy of a board the database never had. Two rules refuse it outright
 * and rightly: an author may only be created keyed by the caller's own uid,
 * and an invite may only name the caller as its inviter. Seeding has to
 * impersonate Dan and Ryan, so it can never work from a browser.
 *
 * So it happens here, with credentials that may actually write it, and the
 * deployed build no longer carries the CSVs at all (see the withhold step in
 * .github/workflows/deploy.yml).
 *
 * The documents are made by the compiler the CSV build reads its files with
 * (src/data/csv/compile.js), so there is one reader of these files. The script
 * adds what only a database needs: an invite for each placeholder author.
 *
 * It runs through vite-node rather than node: the app's imports are
 * extensionless and only Vite's resolver answers them.
 *
 *   # read-only, prints what it would write (--data <folder>, default data-example)
 *   npm run seed:firestore -- --project warroomsuite --dry-run
 *
 *   # for real
 *   npm run seed:firestore -- --project warroomsuite --key ./service-account.json
 *
 *   # a fresh project's first admin; --wipe first empties a used one
 *   npm run seed:firestore -- --project <id> --key <file> --wipe --admin you@example.com
 *
 * It writes only to a project that has no season and no board yet: the ids
 * follow from the files, so a second run would put the experts' work back to
 * them. --wipe empties a used one first. It lists what it will delete and asks
 * for the project id; with --dry-run and the key it only lists.
 *
 * GETTING THE KEY: Firebase console -> Project settings -> Service accounts ->
 * Generate new private key. It bypasses security rules entirely, which is the
 * point and also why it must never be committed — add it to .gitignore or keep
 * it outside the repo.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { accessToken } from './seed/serviceToken.mjs';
import { resolve as resolvePath, dirname } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const ROOT = resolvePath(dirname(fileURLToPath(import.meta.url)), '..');

// ---------------------------------------------------------------------------
// Arguments
// ---------------------------------------------------------------------------

function args(argv) {
    const out = { dryRun: false, project: null, key: null, boards: 'faithful', data: null, wipe: false, admin: null, host: null, chunk: 500, snapshot: null };
    for (let i = 0; i < argv.length; i += 1) {
        const a = argv[i];
        if (a === '--dry-run') out.dryRun = true;
        else if (a === '--wipe') out.wipe = true;
        // The first expert, who is also the first admin. Nobody can be invited from the app without one.
        else if (a === '--admin') out.admin = String(argv[++i] ?? '').trim().toLowerCase();
        else if (a === '--project') out.project = argv[++i];
        else if (a === '--key') out.key = argv[++i];
        else if (a === '--host') out.host = argv[++i];
        else if (a === '--chunk') out.chunk = Number(argv[++i]);
        // Where to write a LOCAL snapshot instead of uploading. See below.
        else if (a === '--snapshot') out.snapshot = argv[++i];
        else if (a === '--boards') out.boards = argv[++i];
        else if (a === '--data') out.data = argv[++i];
        else if (a.startsWith('--')) throw new Error(`Unknown option ${a}`);
    }
    if (!out.project) throw new Error('--project is required (e.g. --project warroomsuite)');
    if (out.admin !== null && !/^\S+@\S+$/.test(out.admin)) throw new Error('--admin takes the email Google signs that person in with');
    if (!['faithful', 'public'].includes(out.boards)) {
        throw new Error("--boards must be 'faithful' (consensus shared, the analysts' orphaned) or 'public' (all shared)");
    }
    // Against the emulator there is no key and no need of one: it accepts the
    // literal bearer token "owner" and applies no rules to it. That is the
    // documented local-development door, and it is the whole reason the test
    // harness can seed a project it has no credentials for.
    // A snapshot writes a file and uploads nothing, so it needs no credentials
    // either — the same reason --dry-run does not.
    if (!out.dryRun && !out.snapshot && !out.key && !out.host) {
        throw new Error('--key <service-account.json> is required unless --dry-run, --snapshot or --host. Rules forbid seeding from a user session: see the header.');
    }
    return out;
}

const opts = args(process.argv.slice(2));

// ---------------------------------------------------------------------------
// Access token, from a service-account key
//
// Signed here rather than with firebase-admin, which is not a dependency of
// this project and would be a large one to add for an operation that is two
// HTTP calls. The assertion is the documented JWT bearer flow.
// ---------------------------------------------------------------------------

/** A JS value as a Firestore Value. */
function toValue(v) {
    if (v === null || v === undefined) return { nullValue: null };
    if (typeof v === 'boolean') return { booleanValue: v };
    if (typeof v === 'number') {
        return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    }
    if (typeof v === 'string') return { stringValue: v };
    // Array.from, not map: a depth chart row keeps its empty slots as HOLES
    // (rosterSync assigns arr[i] directly), and map skips a hole rather than
    // calling the mapper on it. The hole then survives into JSON.stringify as
    // a bare null, which is not a Firestore Value — the real service shrugs
    // and takes it, the emulator refuses the whole commit with "Payload isn't
    // valid for request" and names nothing. Array.from visits holes as
    // undefined, so they become the nullValue an empty slot should be.
    if (Array.isArray(v)) return { arrayValue: { values: Array.from(v, toValue) } };
    if (typeof v === 'object') {
        const fields = {};
        Object.entries(v).forEach(([k, x]) => { fields[k] = toValue(x); });
        return { mapValue: { fields } };
    }
    throw new Error(`Cannot store ${typeof v}`);
}

const toFields = (doc) => {
    const fields = {};
    Object.entries(doc ?? {}).forEach(([k, v]) => { fields[k] = toValue(v); });
    return fields;
};

/** Where Firestore lives: the real service, or an emulator on this machine. */
function documentsBase(project, host) {
    return host
        ? `http://${host}/v1/projects/${project}/databases/(default)/documents`
        : `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;
}

/**
 * Writes documents in batches, addressed by their full path. Each write
 * replaces what is there, which is why `refuseUsed` runs first.
 * 500 writes is the documented per-commit ceiling.
 */
async function commitAll(project, token, writes, { dryRun, host, chunk: size = 500 }) {
    const base = documentsBase(project, host);
    if (dryRun) return;
    for (let i = 0; i < writes.length; i += size) {
        const chunk = writes.slice(i, i + size);
        const res = await fetch(`${base}:commit`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                writes: chunk.map(w => ({
                    update: {
                        name: `projects/${project}/databases/(default)/documents/${w.path}`,
                        fields: toFields(w.doc),
                    },
                })),
            }),
        });
        if (!res.ok) {
            const body = (await res.text()).slice(0, 200);
            // Name what was in the batch. "Payload isn't valid" about 500
            // anonymous documents is not a diagnosis, and bisecting by hand
            // is how an afternoon goes.
            const kinds = [...new Set(chunk.map(w => w.path.split('/').slice(0, -1).join('/')
                .replace(/^boards\/[^/]+\/entries$/, 'boards/*/entries')
                .replace(/^evaluations\/[^/]+\/remarks$/, 'evaluations/*/remarks')
                .replace(/^seasons\/[^/]+\//, 'seasons/*/')))];
            // Find the document the store actually objected to, by sending
            // them one at a time. A batch rejection names nothing, and the
            // alternative is bisecting 500 documents by hand.
            let culprit = null;
            for (const w of chunk) {
                const one = await fetch(`${base}:commit`, {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ writes: [{ update: {
                        name: `projects/${project}/databases/(default)/documents/${w.path}`,
                        fields: toFields(w.doc),
                    } }] }),
                });
                if (!one.ok) { culprit = { w, detail: (await one.text()).slice(0, 200) }; break; }
            }
            throw new Error(
                `Commit failed (HTTP ${res.status}) on documents ${i}-${i + chunk.length - 1}: ${body}\n`
                + `  collections in this batch: ${kinds.join(', ')}\n`
                + (culprit
                    ? `  REFUSED: ${culprit.w.path}\n  doc: ${JSON.stringify(culprit.w.doc).slice(0, 400)}\n  SENT: ${JSON.stringify(toFields(culprit.w.doc)).slice(0, 700)}\n  said: ${culprit.detail}`
                    : '  no single document reproduced it — the batch itself is the problem (size? 500 limit?)'),
            );
        }
        process.stdout.write(`  committed ${Math.min(i + size, writes.length)}/${writes.length}\n`);
    }
}

/**
 * Empties the project, so a seed starts from nothing.
 *
 * Kept, because a person has them and no seed can bring them back: invites,
 * admins, and every profile and published name except the seed's own
 * placeholders. Everything else goes, so anywhere but a demo- project it says
 * what that is first and waits for the project id to be typed.
 */
async function wipe(project, token, { host, preview = false }) {
    const base = documentsBase(project, host);
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const call = async (url, init) => {
        const res = await fetch(url, { headers, ...init });
        if (!res.ok) throw new Error(`Wipe failed (HTTP ${res.status}): ${(await res.text()).slice(0, 300)}`);
        return res.json();
    };
    const pages = async (read) => {
        const out = [];
        let pageToken = '';
        do {
            const j = await read(pageToken);
            out.push(...(j.documents ?? j.collectionIds ?? []));
            pageToken = j.nextPageToken ?? '';
        } while (pageToken);
        return out;
    };

    // Nothing is filed below these, so their documents are not asked.
    const LEAVES = new Set(['players', 'author_names', 'email2author', 'admins', 'settings', 'draft_state',
        'maintainers', 'drafts', 'entries', 'rows', 'bands', 'remarks', 'stages', 'setup', 'prospects', 'prospect_edits',
        'prospect_hidden', 'chart_access']);
    const found = [];
    const walk = async (parent) => {
        const under = await pages(pageToken => call(`${base}${parent}:listCollectionIds`,
            { method: 'POST', body: JSON.stringify({ pageSize: 100, pageToken }) }));
        for (const id of under) {
            // showMissing: a chart's parents are never written, only its rows.
            const documents = await pages(pageToken => call(
                `${base}${parent}/${id}?pageSize=300&showMissing=true${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`));
            for (const d of documents) {
                const path = d.name.split('/documents/')[1];
                // An empty document has no fields; only a missing one has no createTime.
                if (d.createTime) found.push({ name: d.name, path, fields: d.fields ?? {} });
                if (!LEAVES.has(id)) await walk(`/${path}`);
            }
        }
    };
    await walk('');

    const placeholders = new Set(found
        .filter(d => d.path.startsWith('authors/') && d.fields.e?.stringValue?.endsWith('.local'))
        .map(d => d.path.split('/')[1]));
    const kept = ({ path }) => {
        // A kept profile does not keep what is filed under it.
        const [collection, id, under] = path.split('/');
        return collection === 'email2author' || collection === 'admins'
            || ((collection === 'authors' || collection === 'author_names') && !under && !placeholders.has(id));
    };
    const doomed = found.filter(d => !kept(d));
    const targets = doomed.map(d => d.name);
    console.log(`Wipe: ${targets.length} documents; keeping ${found.length - targets.length} (invites, admins, experts' profiles).`);

    const counts = {};
    doomed.forEach(({ path }) => {
        const kind = path.split('/').map((part, i) => (i % 2 ? '*' : part)).join('/');
        counts[kind] = (counts[kind] ?? 0) + 1;
    });
    Object.entries(counts).sort().forEach(([kind, n]) => console.log(`  ${String(n).padStart(6)}  ${kind}`));
    const experts = new Map(found
        .filter(d => d.path.startsWith('authors/') && !placeholders.has(d.path.split('/')[1]))
        .map(d => [d.path.split('/')[1], d.fields.n?.stringValue ?? d.path.split('/')[1]]));
    doomed.filter(d => d.path.split('/').length === 2 && d.path.startsWith('boards/')).forEach((d) => {
        // Anybody's board with an owner, named or not: that one nobody would think of.
        const uid = d.fields.o?.stringValue;
        const owner = uid ? experts.get(uid) ?? uid : experts.get(d.fields.a?.stringValue);
        if (owner) console.log(`  an expert's board goes: ${d.fields.l?.stringValue ?? d.path} (${owner})`);
    });

    if (preview || !targets.length) return;
    if (!project.startsWith('demo-')) await confirmByName(project);

    for (let i = 0; i < targets.length; i += 500) {
        await call(`${base}:commit`, {
            method: 'POST', body: JSON.stringify({ writes: targets.slice(i, i + 500).map(name => ({ delete: name })) }),
        });
        process.stdout.write(`  deleted ${Math.min(i + 500, targets.length)}/${targets.length}\n`);
    }
}

/** Stops before the first write if somebody's season or board is already there. */
async function refuseUsed(project, token, { host }) {
    for (const collection of ['seasons', 'boards']) {
        const res = await fetch(`${documentsBase(project, host)}/${collection}?pageSize=1`, {
            headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error(`Could not look for ${collection} (HTTP ${res.status}): ${(await res.text()).slice(0, 300)}`);
        if ((await res.json()).documents?.length) {
            throw new Error(`${project} already has ${collection}. Writing would put them back to the files; --wipe empties it first. Nothing was written.`);
        }
    }
}

/** Goes on only if the project id is typed. No answer, or no terminal to ask in, is a no. */
async function confirmByName(project) {
    const lines = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await new Promise((resolve) => {
        lines.on('close', () => resolve(''));
        lines.question(`Type the project id (${project}) to delete these for good: `, resolve);
    });
    lines.close();
    if (answer.trim() !== project) throw new Error('Not confirmed; nothing was deleted or written.');
}

/** Invites `email` and makes him admin. What is already there is left as it is. */
async function firstAdmin(project, token, { host }, email) {
    const at = new Date().toISOString();
    for (const [collection, doc] of [
        ['email2author', { invitedBy: 'seed', invitedAt: at }],
        ['admins', { addedBy: 'seed', addedAt: at }],
    ]) {
        const url = `${documentsBase(project, host)}/${collection}/${encodeURIComponent(email)}?currentDocument.exists=false`;
        const res = await fetch(url, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ fields: toFields(doc) }),
        });
        if (!res.ok && res.status !== 409) throw new Error(`Admin not written (HTTP ${res.status}): ${(await res.text()).slice(0, 300)}`);
        console.log(`  ${collection}/${email}${res.ok ? '' : ' was there already'}`);
    }
}

// ---------------------------------------------------------------------------
// Build the documents from the data files
// ---------------------------------------------------------------------------

/** Every CSV under `folder`, by its path in it, decoded as the app decodes an import. */
function readFolder(folder, decodeText) {
    return Object.fromEntries(readdirSync(folder, { recursive: true })
        .filter(path => /\.csv$/i.test(path))
        .map(path => [path, decodeText(readFileSync(resolvePath(folder, path)))]));
}

async function build() {
    // The compiler's readers import the player registry, and with it the
    // repository: without VITE_BACKEND=memory that one is built from .env.local.
    const { backendName } = await import(`${ROOT}/src/data/backend.js`);
    if (backendName() !== 'memory') {
        throw new Error(
            `Expected the memory backend, got "${backendName()}". `
            + 'Run this through "npm run seed:firestore", which sets VITE_BACKEND=memory.',
        );
    }
    const { compile } = await import(`${ROOT}/src/data/csv/compile.js`);
    const { boardFields, authorFields, seasonFields } = await import(`${ROOT}/src/data/fieldNames.js`);
    const { decodeText } = await import(`${ROOT}/src/utils/csvFile.js`);

    const folder = resolvePath(ROOT, opts.data ?? 'data-example');
    const { collections, problems } = compile(readFolder(folder, decodeText));
    // Printed, not fatal: a contradictory row is resolved and the seed is usable.
    problems.forEach(p => console.warn(`  ${p.file}${p.line ? `:${p.line}` : ''}: ${p.text}`));

    if (!Object.keys(collections.boards ?? {}).length) throw new Error(`No boards in ${folder}.`);
    const [seasonId, doc] = Object.entries(collections.seasons)
        .sort((a, b) => seasonFields.fat(b[1]).year - seasonFields.fat(a[1]).year)[0];
    const season = { id: seasonId, ...seasonFields.fat(doc) };

    // A PLACEHOLDER author stands for somebody who has not signed in: no uid is
    // theirs, so nobody can write in their voice. The mock invite makes them
    // show up among the experts, to be revoked like anybody else. The address is
    // on `.local`, where no Google account can exist, and is how --wipe knows
    // them.
    const invitedAt = new Date().toISOString();
    Object.entries(collections.authors ?? {}).forEach(([id, author]) => {
        const email = `${id.replace(/^a_/, '')}@draftboard.local`;
        collections.authors[id] = authorFields.lean({ ...authorFields.fat(author), email, createdAt: invitedAt });
        (collections.email2author ??= {})[email] = { invitedBy: 'seed', invitedAt };
    });
    collections.settings.show.by = 'seed';

    // --boards public makes every board shared instead of leaving the analysts'
    // boards unclaimed. Unclaimed is the faithful shape, and what lets Dan claim
    // his own when he signs in; until he does nobody can write its entries. A
    // public board is writable and can never be owned.
    if (opts.boards === 'public') {
        Object.values(collections.boards).forEach((b) => { b[boardFields.map.authorId] = null; });
    }

    const boards = Object.values(collections.boards).map(doc => boardFields.fat(doc));
    const writes = Object.entries(collections).flatMap(([collection, docs]) =>
        Object.entries(docs).map(([id, doc]) => ({ path: `${collection}/${id}`, doc })));
    return { writes, season, boards };
}

// ---------------------------------------------------------------------------

const { writes, season, boards } = await build();

// Grouped by the COLLECTION a document sits in, not by its first path
// segment. Counting by the first segment filed the roster chart, the free
// agency chart and the setup markers all under "seasons", which read as 56
// season documents and hid whether the stages had seeded at all.
const counts = writes.reduce((acc, w) => {
    const parts = w.path.split('/');
    const key = parts.slice(0, -1).join('/')
        // One line per KIND of thing rather than one per board or per player.
        .replace(/^boards\/[^/]+\/entries$/, 'boards/*/entries')
        .replace(/^evaluations\/[^/]+\/remarks$/, 'evaluations/*/remarks')
        .replace(/^seasons\/[^/]+\//, 'seasons/*/');
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
}, {});

console.log(`\nSeason ${season.year} (${season.id}), ${boards.length} boards, ownership: ${opts.boards}`);
boards.forEach(b => console.log(`  ${b.slug.padEnd(10)} author=${b.authorId ?? 'none (shared)'} owner=${b.ownerId ?? 'none'}`));
console.log('\nDocuments:');
Object.entries(counts).forEach(([k, n]) => console.log(`  ${String(n).padStart(5)}  ${k}`));
console.log(`  ${String(writes.length).padStart(5)}  TOTAL\n`);

/**
 * A snapshot for the local build, instead of an upload.
 *
 * The seeder is not part of the app, and a local-only build still has to come up
 * with a draft class. Those two facts meet here: this process already makes
 * every document, so it writes them to a
 * file and the local adapter hydrates from it on a first run. The app keeps no
 * seeding logic — no CSV parsing, no "if nothing is here, create the defaults",
 * no example evaluations, and no name matching, because the snapshot carries ids.
 *
 * Grouped by collection, which is the shape localAdapter stores: one key per
 * collection, documents inside it. So hydrating is a copy rather than a
 * transformation, and nothing in the app has to know what a seed looks like.
 */
if (opts.snapshot) {
    const byCollection = {};
    writes.forEach(({ path, doc }) => {
        const at = path.lastIndexOf('/');
        const collection = path.slice(0, at);
        const id = path.slice(at + 1);
        (byCollection[collection] ??= {})[id] = doc;
    });

    const body = JSON.stringify({
        // Stamped so a build can tell which season and which shape it shipped,
        // and so a stale snapshot is obvious rather than silently old.
        seededAt: new Date().toISOString(),
        season: { id: season.id, year: season.year },
        documents: writes.length,
        collections: byCollection,
    });
    writeFileSync(opts.snapshot, body);
    console.log(`Snapshot: ${writes.length} documents in ${Object.keys(byCollection).length} collections -> ${opts.snapshot} (${(body.length / 1024).toFixed(0)} KB)`);
    process.exit(0);
}

if (opts.dryRun) {
    // One per collection rather than the first three, which were all seasons
    // and authors and told you nothing about the shape of an entry.
    if (opts.wipe && (opts.key || opts.host)) {
        await wipe(opts.project, opts.host ? 'owner' : await accessToken(opts.key), { host: opts.host, preview: true });
    } else if (opts.wipe) {
        console.log('--wipe: add --key to list what it would delete.');
    }
    console.log('--dry-run: nothing written. One sample per collection:');
    const seen = new Set();
    writes.forEach((w) => {
        const kind = w.path.includes('/entries/') ? 'entries' : w.path.split('/')[0];
        if (seen.has(kind)) return;
        seen.add(kind);
        console.log(`  ${w.path}\n    ${JSON.stringify(w.doc)}`);
    });
    process.exit(0);
}

const token = opts.host ? 'owner' : await accessToken(opts.key);
if (opts.wipe) await wipe(opts.project, token, { host: opts.host });
else await refuseUsed(opts.project, token, { host: opts.host });
console.log(`Writing to ${opts.project}${opts.host ? ` (emulator at ${opts.host})` : ''}...`);
await commitAll(opts.project, token, writes, { dryRun: false, host: opts.host, chunk: opts.chunk });
if (opts.admin) await firstAdmin(opts.project, token, { host: opts.host }, opts.admin);
console.log('Done.');
