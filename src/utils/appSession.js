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

export const SESSION_VERSION = 1;

export function exportSession() {
    const data = {};
    ownedKeys().forEach(k => {
        const raw = localStorage.getItem(k);
        if (raw !== null) data[k] = raw;
    });
    return JSON.stringify({
        format: 'draftboard-session',
        version: SESSION_VERSION,
        exportedAt: new Date().toISOString(),
        data,
    }, null, 2);
}

const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);

/** A collection, or a draft of one's own: JSON, and every record in it a record. */
function damaged(key, value) {
    const collection = key.startsWith('db_');
    if (!collection && !key.startsWith('own_draft_')) return false;
    try {
        const parsed = JSON.parse(value);
        return !isObject(parsed) || (collection && !key.startsWith('db_own_') && !Object.values(parsed).every(isObject));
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
export function importSession(text) {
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
        if (typeof v !== 'string') return;
        if (damaged(k, v)) throw new Error(`The session file is damaged at "${k}". Nothing was changed.`);
        toWrite.push([k, v]);
    });
    if (!toWrite.length) throw new Error('Session file contained no recognizable DraftBoard data.');

    // Clear the app's own keys first so stages absent from the bundle don't
    // linger from whatever was in the browser before. Read before writing:
    // ownedKeys() enumerates what is present, and the writes below add to it.
    const before = ownedKeys().map(k => [k, localStorage.getItem(k)]);
    const clear = () => ownedKeys().forEach(k => localStorage.removeItem(k));
    try {
        clear();
        toWrite.forEach(([k, v]) => localStorage.setItem(k, v));
    } catch {
        // A full browser, most likely. What was there fitted a moment ago.
        clear();
        before.forEach(([k, v]) => localStorage.setItem(k, v));
        throw new Error('The session could not be stored (is the browser full?). Nothing was changed.');
    }

    return { restored: toWrite.map(([k]) => k) };
}
