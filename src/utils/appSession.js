/**
 * Whole-app session bundle — every stage's state in one JSON file.
 *
 * The per-view CSV exports (draft session, roster, FA candidates, scouting
 * overlay, board rankings) each stay as they are: they're the interchange
 * format, human-editable in a spreadsheet, and each is useful on its own.
 * This is the complementary thing they can't do — a single "save my whole
 * offseason and restore it on another machine" file that can't get out of
 * sync across five separate exports.
 *
 * Deliberately JSON, not CSV: this is a backup/restore artifact spanning
 * heterogeneous shapes, not a table anyone should hand-edit.
 */

// Which keys the app owns now lives in appStorage.js. It used to be a literal
// list here, which quietly stopped naming the scouting boards the moment a
// board's key became its id — so a session file was being written with no
// boards in it at all.
import { ownedKeys, isOwnedKey } from './appStorage';
import { device } from '../data/device';
import { queueRecordId, repository } from '../data/repository';
import { noteImported } from './backup';
import { editRefusal, getCurrentUser } from './permissions';

export const SESSION_VERSION = 1;

/*
 * A file names what it holds as it was named when everything was kept in
 * localStorage, so that files made then import as they are:
 *
 *     db_<collection>      the local build's data
 *     db_own_<name>_v1     this person's own work over a backend
 *     own_draft_<season>   a draft of one's own
 *     pending_writes_v1    writes that have not reached the store
 */
const OWN = /^db_own_(.+)_v1$/;
const DRAFT = /^own_draft_(.+)$/;
const QUEUE = 'pending_writes_v1';
const kept = () => device.records().filter(({ key: [area] }) => /^(local$|draft$|mine:|queue:)/.test(area));

/** What this browser holds, under a file's names, each value as text. */
function held() {
    const out = {};
    kept().forEach(({ key: [area, collection, id], doc }) => {
        if (area === 'local') (out[`db_${collection}`] ??= {})[id] = doc;
        else if (area === 'draft') out[`own_draft_${collection}`] = doc;
        else if (area.startsWith('queue:')) (out[QUEUE] ??= []).push(doc);
        else {
            const file = out[`db_own_${area.slice('mine:'.length)}_v1`] ??= { mine: {}, v: 4 };
            (file.mine[collection] ??= {})[id] = doc;
        }
    });
    return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, JSON.stringify(v)]));
}

/** The records a file's entry stands for. */
function recordsOf(name, value) {
    const own = OWN.exec(name), draft = DRAFT.exec(name);
    if (name === QUEUE) {
        return value.filter(w => w?.collection && w?.id)
            .map(w => ({ key: [`queue:${repository.adapter.name}`, w.collection, queueRecordId(w)], doc: w }));
    }
    if (draft) return [{ key: ['draft', draft[1], ''], doc: value }];
    if (own) {
        return Object.entries(value.mine ?? {}).flatMap(([collection, docs]) => Object.entries(docs)
            .map(([id, doc]) => ({ key: [`mine:${own[1]}`, collection, id], doc })));
    }
    return Object.entries(value).map(([id, doc]) => ({ key: ['local', name.slice('db_'.length), id], doc }));
}

export function exportSession() {
    const data = held();
    ownedKeys().forEach(k => {
        const raw = localStorage.getItem(k);
        if (raw !== null) data[k] = raw;
    });
    return JSON.stringify({
        format: 'draftboard-session',
        version: SESSION_VERSION,
        exportedAt: new Date().toISOString(),
        owner: { id: repository.identity(), expert: repository.isExpert() },
        data,
    }, null, 2);
}

/** Every identity a file's chart paths, and its unsent writes' paths, name. */
function identitiesIn(data) {
    const found = new Set();
    const scopes = path => [...String(path).matchAll(/\/scopes\/([^/]+)/g)].forEach(([, id]) => { if (id !== 'official') found.add(id); });
    Object.entries(data).forEach(([name, value]) => {
        try {
            if (OWN.test(name)) Object.keys(JSON.parse(value).mine ?? {}).forEach(scopes);
            if (name === QUEUE) JSON.parse(value).forEach(w => scopes(w?.collection));
        } catch { /* a damaged entry is refused further on */ }
    });
    return [...found];
}

/**
 * How a file is taken by whoever is here: `rename`, an identity in it that
 * becomes theirs; `own`, whether the work of its own is taken at all.
 *
 * An expert takes only their own: their next edit would publish somebody
 * else's. A visitor takes a file's work as theirs.
 *
 * Unsent writes are taken by nobody: they are sent with the rights of whoever
 * imports, and nothing shows who wrote a file.
 */
export function takenFrom(parsed) {
    const me = repository.identity();
    const ids = identitiesIn(parsed.data);
    const owner = parsed.owner?.id ?? (ids.length === 1 ? ids[0] : null);
    const mine = !!owner && owner === me;
    if (repository.isExpert()) {
        // A file from before owners were written, holding nothing that names one, is nobody else's to publish either.
        return { rename: null, own: mine };
    }
    return { rename: owner && me && !mine ? [owner, me] : null, own: true };
}

/** Whose file this is cannot be judged yet. */
function unready() {
    // Signed in but not checked passes for a visitor, who takes a file's work as their own.
    if (getCurrentUser()?.unconfirmed) return editRefusal()?.message;
    return repository.identity() == null ? 'The app is not ready yet. Try again in a moment.' : null;
}

/** A file whose data this build never reads would replace what is held with nothing. */
function fromAnotherBuild(data) {
    const backend = /^layered\((.*)\)$/.exec(repository.adapter.name)?.[1];
    const names = Object.keys(data);
    const local = names.some(k => k.startsWith('db_') && !OWN.test(k));
    const own = names.map(k => OWN.exec(k)?.[1]).filter(Boolean);
    return backend
        ? !own.includes(backend) && (local || own.length > 0)
        : !local && own.length > 0;
}

/** What a file holds that will be left out, in words; null when everything is taken. */
export function leftOut(text) {
    let parsed;
    try { parsed = JSON.parse(text); } catch { return null; }
    if (!parsed?.data) return null;
    const has = test => Object.keys(parsed.data).some(test);
    const said = [
        !takenFrom(parsed).own && has(k => OWN.test(k)) && 'The file does not say it is from this account, so its own changes are not taken; what you have stays.',
        has(k => k === QUEUE) && 'Changes it holds that were never sent to the database are not taken.',
    ].filter(Boolean);
    return said.join(' ') || null;
}

/** `value` with the identity `from` turned into `to`, wherever it stands. */
function renamed(value, from, to) {
    if (typeof value === 'string') {
        if (value === from) return to;
        if (value.includes('/')) return value.split('/').map(part => (part === from ? to : part)).join('/');
        return value.endsWith(`_${from}`) ? `${value.slice(0, -from.length)}${to}` : value;
    }
    if (Array.isArray(value)) return value.map(v => renamed(v, from, to));
    if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, renamed(v, from, to)]));
    return value;
}

const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);

/** A collection, or a draft of one's own: JSON, and every record in it a record. */
function damaged(key, value) {
    const collection = key.startsWith('db_');
    if (!collection && !DRAFT.test(key) && key !== QUEUE) return false;
    try {
        const parsed = JSON.parse(value);
        if (key === QUEUE) return !Array.isArray(parsed);
        return !isObject(parsed) || (collection && !OWN.test(key) && !Object.values(parsed).every(isObject));
    } catch {
        return true;
    }
}
export function sessionFilename() {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `draftboard_session_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
}

/**
 * Validates and applies a session bundle. Throws with a readable message
 * rather than partially applying — a half-restored session across five
 * interdependent stages would be worse than a clean failure.
 *
 * Returns a summary of what was restored so the caller can report it.
 */
export async function importSession(text) {
    let parsed;
    try {
        parsed = JSON.parse(text);
    } catch {
        throw new Error('Not a valid session file (could not parse JSON).');
    }
    if (parsed?.format !== 'draftboard-session') {
        throw new Error('Not a DraftBoard session file.');
    }
    if (typeof parsed.version !== 'number' || parsed.version > SESSION_VERSION) {
        throw new Error(`Session file version ${parsed.version} is newer than this app supports.`);
    }
    if (!parsed.data || typeof parsed.data !== 'object') {
        throw new Error('Session file has no data.');
    }

    // Everything is checked before anything is touched, so a damaged file
    // cannot leave the app half-restored.
    const toWrite = [];
    Object.entries(parsed.data).forEach(([k, v]) => {
        if (!isOwnedKey(k)) return; // ignore unknown keys rather than trusting them
        if (typeof v !== 'string' || damaged(k, v)) throw new Error(`The session file is damaged at "${k}". Nothing was changed.`);
        toWrite.push([k, v]);
    });
    if (!toWrite.length) throw new Error('Session file contained no recognizable DraftBoard data.');
    if (fromAnotherBuild(parsed.data)) {
        throw new Error('This file is from another version of DraftBoard and holds nothing this one reads. Nothing was changed.');
    }
    if (unready()) throw new Error(`${unready()} Nothing was changed.`);

    // The file replaces what is held, so that a stage it does not mention does
    // not linger — for the parts it is taken for: what it may not bring leaves
    // what is here alone. All of it in one write: the database takes all or none.
    const { rename, own } = takenFrom(parsed);
    const taken = ([area]) => (area.startsWith('mine:') ? own : !area.startsWith('queue:'));
    const before = kept().filter(r => taken(r.key));
    const puts = new Map(toWrite.filter(([k]) => k.startsWith('db_') || DRAFT.test(k) || k === QUEUE)
        .flatMap(([k, v]) => recordsOf(k, JSON.parse(v)))
        .filter(r => taken(r.key))
        .map(r => (rename ? { key: r.key.map(part => renamed(part, ...rename)), doc: renamed(r.doc, ...rename) } : r))
        .map(r => [JSON.stringify(r.key), r]));
    const replace = (held, next) => [
        ...held.filter(r => !next.has(JSON.stringify(r.key))).map(r => ({ key: r.key, gone: true })),
        ...next.values(),
    ];
    await device.write(replace(before, puts));
    if (device.problem()) {
        await device.write(replace(kept().filter(r => taken(r.key)), new Map(before.map(r => [JSON.stringify(r.key), r]))));
        throw new Error('The session could not be stored (is the browser full?). Nothing was changed.');
    }

    const settings = toWrite.filter(([k]) => !k.startsWith('db_') && !DRAFT.test(k) && k !== QUEUE);
    ownedKeys().forEach(k => localStorage.removeItem(k));
    try {
        settings.forEach(([k, v]) => localStorage.setItem(k, v));
    } catch { /* a setting that cannot be kept is a setting at its default */ }

    noteImported();
    return { restored: toWrite.map(([k]) => k) };
}
