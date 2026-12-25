/**
 * Puts the shipped season into Firestore, once, from outside the app.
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
 * WHY IT RUNS THE APP'S OWN CODE. Every document shape here — the short field
 * names, the id scheme, the float spacing inside a tier, which board gets an
 * author and which does not — is decided by src/. A script that rebuilt those
 * shapes would be a second implementation of them, and it would drift on the
 * first rename. Instead this points the app at an in-memory backend, runs the
 * real openBoards() and the real seedBoard(), and then uploads whatever the
 * repository ends up holding. If the shapes change, this follows for free.
 *
 * That is also why it is run through vite-node rather than node: the app's
 * imports are extensionless and only Vite's resolver answers them.
 *
 *   # read-only, prints what it would write
 *   npm run seed:firestore -- --project warroomsuite --dry-run
 *
 *   # for real
 *   npm run seed:firestore -- --project warroomsuite --key ./service-account.json
 *
 *   # a fresh project's first admin; --wipe first empties a used one
 *   npm run seed:firestore -- --project <id> --key <file> --wipe --admin you@example.com
 *
 * --wipe lists what it will delete and asks for the project id; with --dry-run
 * and the key it only lists.
 *
 * GETTING THE KEY: Firebase console -> Project settings -> Service accounts ->
 * Generate new private key. It bypasses security rules entirely, which is the
 * point and also why it must never be committed — add it to .gitignore or keep
 * it outside the repo.
 */
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { accessToken } from './seed/serviceToken.mjs';
import { resolve as resolvePath, dirname } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const ROOT = resolvePath(dirname(fileURLToPath(import.meta.url)), '..');

// ---------------------------------------------------------------------------
// Arguments
// ---------------------------------------------------------------------------

function args(argv) {
    const out = { dryRun: false, project: null, key: null, boards: 'faithful', wipe: false, admin: null, host: null, chunk: 500, snapshot: null };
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

/**
 * Writes documents in batches, addressed by their full path.
 *
 * Each write is an upsert, but that does NOT make the script idempotent: the
 * ids come from the app's own generator and are fresh every run, so a second
 * run adds a second season, a second set of boards and 328 more player
 * records rather than replacing the first. Player duplicates are the damaging
 * one — the registry exists to stop one man having two records.
 *
 * So this is a ONE-SHOT tool for an empty project, and --wipe is how you get
 * an empty project. 500 writes is the documented per-commit ceiling.
 */
/** Where Firestore lives: the real service, or an emulator on this machine. */
function documentsBase(project, host) {
    return host
        ? `http://${host}/v1/projects/${project}/databases/(default)/documents`
        : `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;
}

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
 * Empties the project, so a seed starts from nothing. The ids are fresh each
 * run: without this a second seed sits beside the first.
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
    const LEAVES = new Set(['players', 'authors', 'author_names', 'email2author', 'admins', 'settings', 'draft_state',
        'maintainers', 'entries', 'rows', 'bands', 'remarks', 'stages', 'setup', 'prospects', 'prospect_edits',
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
        const [collection, id] = path.split('/');
        return collection === 'email2author' || collection === 'admins'
            || ((collection === 'authors' || collection === 'author_names') && !placeholders.has(id));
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

/**
 * Serves public/ over fetch, so the app's own seeding paths work unchanged.
 *
 * Every one of them reaches for its file with fetch(`${import.meta.env.BASE_URL}`
 * + name) — loadFiles, playerFacts, the roster and free-agency snapshots, the
 * example evaluations, the completed draft. In node there is no server and no
 * base URL, so rather than reimplement six loaders, this answers them from
 * disk.
 *
 * Anything not under public/ gets a 404 rather than a thrown error, because
 * that is what those callers are written against: loadFiles caches null on a
 * failed fetch, playerFacts treats a non-ok response as no rows. A throw would
 * take paths down that are built to cope.
 */
function servePublicOverFetch() {
    const real = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
        const url = String(input?.url ?? input);
        // Absolute URLs are the real thing (the OAuth token endpoint).
        if (/^https?:\/\//.test(url)) return real(input, init);
        const name = url.split("/").filter(Boolean).pop() ?? "";
        // seed-data/, not public/. These files are the seeder INPUT and are not
        // shipped: an app that can fetch them is an app that can decide who a
        // player is from a text file it happens to carry. Moving them out of
        // public/ makes that impossible rather than merely unused.
        const file = `${ROOT}/seed-data/${name}`;
        if (!name || !existsSync(file)) {
            return new Response("not found", { status: 404, statusText: "Not Found" });
        }
        return new Response(readFileSync(file), { status: 200 });
    };
    return () => { globalThis.fetch = real; };
}

// ---------------------------------------------------------------------------
// Build the season by running the app against an in-memory store
// ---------------------------------------------------------------------------

async function build() {
    const restoreFetch = servePublicOverFetch();
    try {
    const { repository } = await import(`${ROOT}/src/data/repository.js`);

    // The backend has to be memory, and it has to be set in the ENVIRONMENT
    // before vite-node starts — see the npm script. Assigning process.env in
    // here does nothing: import.meta.env is resolved when Vite transforms the
    // module, not when it runs, so the app would build the adapter .env.local
    // names and this script would sit there reading the live project and
    // logging permission-denied, which is exactly what it did first time.
    if (repository.adapter?.name !== 'memory') {
        throw new Error(
            `Expected the memory backend, got "${repository.adapter?.name}". `
            + 'Run this through "npm run seed:firestore", which sets VITE_BACKEND=memory.',
        );
    }
    const { openBoards, listBoards } = await import(`${ROOT}/src/utils/boardRegistry.js`);
    const { currentSeason } = await import(`${ROOT}/src/utils/seasons.js`);
    const { parseRankings } = await import(`${ROOT}/src/utils/dataParser.js`);
    const { resolveAll, openRegistry, PLAYERS } = await import(`${ROOT}/src/utils/playerRegistry.js`);
    const { seedBoard } = await import(`${ROOT}/scripts/seed/seedBoard.js`);
    const { entriesPath } = await import(`${ROOT}/src/data/boardEntries.js`);
    const { seedInitialBoards, rankingsFileOf } = await import(`${ROOT}/scripts/seed/initialBoards.js`);
    const { seedFreeAgency } = await import(`${ROOT}/scripts/seed/freeAgency.js`);
    const { readSeedChart } = await import(`${ROOT}/scripts/seed/chart.js`);
    const { applyPlayerFacts } = await import(`${ROOT}/scripts/seed/playerFacts.js`);
    const { seedExampleEvaluations } = await import(`${ROOT}/scripts/seed/exampleEvaluations.js`);
    const faState = await import(`${ROOT}/src/utils/faState.js`);
    const rosterState = await import(`${ROOT}/src/utils/rosterState.js`);
    const { writeDraft, DRAFT_STATE } = await import(`${ROOT}/src/data/draftStore.js`);
    const { deserializeDraftState } = await import(`${ROOT}/src/utils/sessionSerializer.js`);
    const { highestDraftPick } = await import(`${ROOT}/src/utils/draftPhase.js`);

    // seedInitialBoards() is the thing that knows what the shipped season IS:
    // one season, three boards, an author and a mock invite for each analyst,
    // and consensus deliberately author-less.
    //
    // It used to be openBoards(), in the app, which loaded the board records and
    // created them if it found none. Running the app's own seeding was the whole
    // point of this script — and it was also the defect: the same function that
    // decided the store was empty wrote the defaults into it, so every client
    // that could not reach the shared store seeded a private season over it. The
    // logic is here now (seed/initialBoards.js) and the app only loads.
    await openRegistry();
    await openBoards();        // loads; writes nothing
    await seedInitialBoards();
    repository.invalidate();   // written underneath the caches openBoards filled
    await openBoards();

    const season = currentSeason();
    if (!season) throw new Error('seedInitialBoards() produced no season — read it before trusting this script.');

    // Contradictory rows, reported while somebody can still fix the CSV —
    // before 1777 documents are built out of it. The app used to check this on
    // every load and show a banner; it does not read the files any more, and a
    // pool built from board entries cannot contain a duplicate.
    const { reportRankingDuplicates } = await import(`${ROOT}/scripts/seed/checkRankings.mjs`);
    reportRankingDuplicates(["rankings_consensus.csv", "rankings_dan.csv", "rankings_ryan.csv"].map(f => `${ROOT}/seed-data/${f}`));

    const boards = listBoards();
    if (!boards.length) throw new Error('seedInitialBoards() produced no boards.');

    // Each file, parsed. The union across them is what every board carries:
    // a player one analyst ranked and another did not is UNRANKED on the
    // second board, not missing from it, or there is nowhere to disagree.
    const parsed = new Map();
    for (const b of boards) {
        const name = rankingsFileOf(b.slug);
        if (!name) continue;
        const file = `${ROOT}/seed-data/${name}`;
        if (!existsSync(file)) throw new Error(`Missing ${file}. The CSVs stay in the repo even though the build withholds them.`);
        parsed.set(b.id, (parseRankings(readFileSync(file, 'utf8')) || []).filter(p => p?.name));
    }

    // The union, joined on the id every row carries: an analyst's file may label
    // a player differently, and it is still the same player.
    const union = new Map();
    for (const [, rows] of parsed) {
        for (const p of rows) {
            if (!p.id) throw new Error(`A ranking row without an id: ${p.name}`);
            if (!union.has(p.id)) union.set(p.id, { id: p.id, name: p.name, position: p.position ?? '', school: p.school ?? '' });
        }
    }

    // They are this season's prospects, so each carries its class year.
    const cast = [...union.values()];
    resolveAll(cast.map(p => ({ ...p, draftYear: season.year })));

    // Every board gets the whole cast, overlaid with its own file's placements.
    for (const b of boards) {
        const own = new Map((parsed.get(b.id) ?? []).map(p => [p.id, p]));

        const pool = cast.map((p) => {
            const mine = own.get(p.id);
            return {
                ...p,
                // This analyst's reading of where he plays, where the file has one.
                position: mine?.position || p.position,
                // Absent from this analyst's file means unranked here, which is
                // a null round rather than a bad one.
                round: mine?.round ?? null,
                tier: mine?.tier ?? null,
                isFavorite: mine?.isFavorite ?? false,
                tag: mine?.tag ?? null,
            };
        });
        seedBoard(b.id, pool);
    }

    // Who is in this season's pool, marked on the players themselves, so a
    // listener can be scoped to one season instead of watching all 720 records.
    // See seed/stampPools.js for why that is the shape and not "read by id".
    const { stampPools } = await import(`${ROOT}/scripts/seed/stampPools.js`);
    const marked = stampPools(season.id, boards.map(b => b.id));
    // Charts and the draft mark their own players as they are written.
    repository.commit('seasons', [{ id: season.id, doc: { m: true }, merge: true }]);
    console.log(`Pool: ${marked} players marked as in season ${season.id}.`);

    // ---- the other stages -------------------------------------------------
    //
    // The boards are not the season. Withholding the CSVs stopped the facts,
    // the roster, free agency, the completed draft and the example
    // evaluations from seeding too, so all five belong here or the project
    // comes up with three boards and four empty stages.

    // Facts first: school and draft outcome go onto the registry records the
    // boards just created, and everything below reads players.
    await applyPlayerFacts();

    // Free agency is the pre-draft roster — what the offseason starts from.
    // ensureSeeded does the fetch, the parse and the write, and knows which
    // season it belongs to.
    await seedFreeAgency();

    // The roster is the day before cutdown. RosterView does this on its
    // bootstrap screen; there is no view here, so the two calls it makes are
    // made directly.
    if (rosterState.loadState() === null) {
        rosterState.saveState(readSeedChart('roster'));
    }

    // The completed draft. Its rows carry ids; a player no ranking file has (a
    // UDFA, another class) is made here, because writeDraft only hangs picks on
    // records. UDFA rows carry the literal string rather than a number, which is
    // why the pick counter comes from highestDraftPick.
    const picksFile = `${ROOT}/seed-data/DraftBoard_Picks.csv`;
    if (existsSync(picksFile)) {
        const { draftedPlayers, ourPicksLeft } = deserializeDraftState(readFileSync(picksFile, "utf8"));
        if (draftedPlayers.length || ourPicksLeft.length) {
            resolveAll(draftedPlayers.map(d => ({ id: d.playerId, name: d.name, position: d.position, school: d.school })));
            writeDraft(season.id, {
                draftedPlayers,
                ourPicksLeft,
                currentPick: (highestDraftPick(draftedPlayers) ?? 0) + 1,
                remotePicks: [],
            });
        }
    }

    // The worked example, filed under Dan — see exampleEvaluations.js for why
    // a named analyst and not a voice of its own. Needs the boards, which is
    // why it is last.
    await seedExampleEvaluations();

    // A seeded roster or free agency board is the SHOW's, not this process's.
    //
    // The seed runs the app against a memory backend, where identity() is
    // 'local' — so every chart it produces lands under scopes/local, which on
    // the shared project would be a scope belonging to nobody: unreadable as
    // official, unwritable by any expert, and invisible to every client, since
    // a client reads its own scope and then falls back to official. Re-aimed
    // here rather than by teaching the roster import a scope, because the
    // seeder is the only caller that is not a person.
    const officialise = (collection) => collection.replace(
        /^seasons\/([^/]+)\/charts\/([^/]+)\/scopes\/local(\/|$)/,
        'seasons/$1/charts/$2/scopes/official$3',
    );

    // Whatever the app ended up holding, as paths.
    const writes = [];
    // Every collection the run produced, rather than a list written out here:
    // the list silently omitted whatever the app gained since it was written,
    // which is how four stages got left out of the first version of this.
    //
    // Both sources, because there are two. The repository caches what it
    // loaded; the layered store writes through to the ADAPTER without the
    // repository ever seeing the collection. Asking only the repository lost
    // every example remark, on every run, silently — the seed reported 1768
    // documents and contained no evaluations at all.
    const held = new Set([
        ...repository.collections(),
        ...(repository.adapter.collections?.() ?? []),
    ]);
    for (const collection of held) {
        // Loaded before it is read: docs() answers from the repository's cache,
        // so a collection only the adapter knows about reads back as empty.
        // Naming it in the set above was not enough — the first version of this
        // fix still shipped 1768 documents and no remarks.
        await repository.ready(collection);
        const docs = repository.docs(collection) ?? {};
        Object.entries(docs).forEach(([id, doc]) => {
            if (doc) writes.push({ path: `${officialise(collection)}/${id}`, doc });
        });
    }
    // Optional flattening: make every board shared rather than leaving the
    // analysts' boards orphaned. Orphaned is the faithful shape — a personal
    // board nobody has claimed — and it is what lets Dan claim his own when he
    // signs in. The cost is that until he does, NOBODY can write its entries
    // (an orphaned board is readable by any expert and writable by none), so
    // if you want the boards editable by any expert immediately, pass
    // --boards public and accept that they can then never be owned.
    if (opts.boards === 'public') {
        writes.forEach(w => {
            if (w.path.startsWith('boards/') && w.path.split('/').length === 2) {
                w.doc = { ...w.doc, a: null };
            }
        });
    }

    return { writes, season, boards };
    } finally {
        restoreFetch();
    }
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
 * with a draft class. Those two facts meet here: this process already produces
 * every document the app would have produced for itself, so it writes them to a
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
console.log(`Writing to ${opts.project}${opts.host ? ` (emulator at ${opts.host})` : ''}...`);
await commitAll(opts.project, token, writes, { dryRun: false, host: opts.host, chunk: opts.chunk });
if (opts.admin) await firstAdmin(opts.project, token, { host: opts.host }, opts.admin);
console.log('Done.');
