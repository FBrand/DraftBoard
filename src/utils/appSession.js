/**
 * Reading a backup file back. utils/backupFile.js writes it; a file of the
 * first layout, which held this browser's own records as text, is read here.
 */

// Which keys the app owns now lives in appStorage.js. It used to be a literal
// list here, which quietly stopped naming the scouting boards the moment a
// board's key became its id — so a session file was being written with no
// boards in it at all.
import { ownedKeys, isOwnedKey, isSettingKey, writeSettings } from './appStorage';
import { FILE_VERSION, renamed, takeBackup } from './backupFile';
import { readLive } from '../data/everything';
import { asCopies, fromOldLocal, isOldLocal } from './oldLocal';
import { boardFields } from '../data/fieldNames';
import { addToSeasons } from './seasonPlayers';
import { removeFromSeasons } from './prospects';
import { correctPlayers } from './oldBackup';
import { device } from '../data/device';
import { repository } from '../data/repository';
import { DRAFT, OWN, QUEUE, isData, recordsOf } from '../data/sessionRecords';
import { noteImported } from './backup';
import { editRefusal, getCurrentUser } from './permissions';

export const SESSION_VERSION = FILE_VERSION;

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

const changesPublishedBoards = parsed => Object.keys(parsed.own ?? {})
    .some(path => !!parsed.data.boards?.[/^boards\/([^/]+)\/entries$/.exec(path)?.[1]]);

/** What a file holds that will be left out, in words; null when everything is taken. */
export function leftOut(text) {
    let parsed;
    try { parsed = JSON.parse(text); } catch { return null; }
    if (!parsed?.data) return null;
    if (parsed.version === FILE_VERSION) {
        return [
            repository.isExpert() && (parsed.owner?.id === repository.identity()
                ? 'As an expert, only your drafts and settings are taken from it for now.'
                : 'As an expert, nothing is taken from somebody else\'s file for now.'),
            !repository.isExpert() && changesPublishedBoards(parsed)
                && 'Changes it holds to the experts\' boards are not shown: copy the board to change it.',
            parsed.missing?.length && `The file says it could not read: ${parsed.missing.slice(0, 3).join(', ')}.`,
        ].filter(Boolean).join(' ') || null;
    }
    const has = test => Object.keys(parsed.data).some(test);
    const said = [
        !takenFrom(parsed).own && has(k => OWN.test(k)) && 'The file does not say it is from this account, so its own changes are not taken; what you have stays.',
        has(k => k === QUEUE) && 'Changes it holds that were never sent to the database are not taken.',
    ].filter(Boolean);
    return said.join(' ') || null;
}

const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);

/** Own work, or a draft of one's own: JSON, and every record in it a record. */
function damaged(key, value) {
    if (!OWN.test(key) && !DRAFT.test(key) && key !== QUEUE) return false;
    try {
        const parsed = JSON.parse(value);
        if (key === QUEUE) return !Array.isArray(parsed);
        if (!isObject(parsed)) return true;
        // A null record is one they took away.
        return OWN.test(key) && !Object.values(parsed.mine ?? {})
            .every(docs => isObject(docs) && Object.values(docs).every(d => d === null || isObject(d)));
    } catch {
        return true;
    }
}
export function sessionFilename() {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `draftboard_session_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
}

/** A file of the old local app: what differs from the published data becomes own work. */
async function takeOldLocal(parsed, choices, { correct, drop }) {
    if (unready()) throw new Error(`${unready()} Nothing was changed.`);
    if (repository.isExpert()) throw new Error('A file of the old local app is not restored for an expert yet. Nothing was changed.');
    const me = repository.identity();
    let turned, published;
    try {
        published = (await readLive()).data;
        turned = fromOldLocal(parsed.data, published, me, choices);
    } catch {
        throw new Error('The session file is damaged. Nothing was changed.');
    }
    const { taken, questions, added, removed, corrections, ...work } = turned;
    if (questions.length) throw new Error('The published players have changed meanwhile. Import the file again. Nothing was changed.');
    const own = asCopies(work.own, published, me);
    // They will look for their changes on the board they made them on.
    const copied = Object.keys(own.boards ?? {}).filter(id => !work.own.boards?.[id]).map((id) => {
        const { label } = boardFields.fat(own.boards[id]);
        return `Your changes to ${label.replace(/ \(mine\)$/, '')} are in a copy: ${label}.`;
    });
    await takeBackup({ owner: { id: me }, exportedAt: parsed.exportedAt, ...work, own });
    await addToSeasons(added);
    if (drop) await removeFromSeasons(removed);
    const alike = correct ? await correctPlayers(corrections) : [];
    noteImported();
    const said = [taken, ...copied, alike.length && `Not corrected, as two players would be alike: ${alike.join(', ')}.`]
        .filter(Boolean).join(' ');
    return { restored: Object.keys(work.own), said };
}

/**
 * Validates and applies a session bundle. Throws with a readable message
 * rather than partially applying — a half-restored session across five
 * interdependent stages would be worse than a clean failure.
 *
 * Returns a summary of what was restored so the caller can report it.
 */
export async function importSession(text, { useData = false, choices, correct = false, drop = false } = {}) {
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
    if (parsed.version === FILE_VERSION) {
        if (unready()) throw new Error(`${unready()} Nothing was changed.`);
        const taken = await takeBackup(parsed, { useData });
        noteImported();
        return taken;
    }

    if (isOldLocal(parsed.data)) return takeOldLocal(parsed, choices, { correct, drop });

    // Everything is checked before anything is touched, so a damaged file
    // cannot leave the app half-restored.
    const toWrite = [];
    Object.entries(parsed.data).forEach(([k, v]) => {
        if (!isOwnedKey(k)) return; // ignore unknown keys rather than trusting them
        if (typeof v !== 'string' || damaged(k, v)) throw new Error(`The session file is damaged at "${k}". Nothing was changed.`);
        toWrite.push([k, v]);
    });
    if (!toWrite.length) throw new Error('Session file contained no recognizable DraftBoard data.');
    if (unready()) throw new Error(`${unready()} Nothing was changed.`);

    // The file replaces what is held, so that a stage it does not mention does
    // not linger — for the parts it is taken for: what it may not bring leaves
    // what is here alone. All of it in one write: the database takes all or none.
    const { rename, own } = takenFrom(parsed);
    const taken = ([area]) => (area === 'mine' ? own : area !== 'queue');
    const before = device.records().filter(isData).filter(r => taken(r.key));
    const puts = new Map(toWrite.filter(([k]) => OWN.test(k) || DRAFT.test(k) || k === QUEUE)
        .flatMap(([k, v]) => recordsOf(k, JSON.parse(v)))
        .filter(r => taken(r.key))
        .map(r => (rename ? { key: r.key.map(part => renamed(part, ...rename)), doc: renamed(r.doc, ...rename) } : r))
        .map(r => [JSON.stringify(r.key), r]));
    const replace = (held, next) => [
        ...held.filter(r => !next.has(JSON.stringify(r.key))).map(r => ({ key: r.key, gone: true })),
        ...next.values(),
    ];
    if (!await repository.replaceOwn(replace(before, puts))) {
        await repository.replaceOwn(replace(device.records().filter(isData).filter(r => taken(r.key)), new Map(before.map(r => [JSON.stringify(r.key), r]))));
        throw new Error('The session could not be stored (is the browser full?). Nothing was changed.');
    }

    const settings = toWrite.filter(([k]) => !OWN.test(k) && !DRAFT.test(k) && k !== QUEUE);
    ownedKeys().filter(isSettingKey).forEach(k => localStorage.removeItem(k));
    writeSettings(settings.filter(([k]) => isSettingKey(k)));

    noteImported();
    return { restored: toWrite.map(([k]) => k) };
}
