/**
 * What only this browser holds, and when it was last put in a file.
 *
 * A download can only be started: whether the file was saved, the app never
 * learns. "Backed up" means started.
 */
import { device } from '../data/device';
import { repository } from '../data/repository';

const KEY = 'backup_v1';
const DAY = 86_400_000;
const QUIET = 7 * DAY;

/** Areas of the device store that exist nowhere else. Unsent writes are not counted: a file does not bring them back. */
const onlyHere = area => area === 'draft' || area === 'mine';

const read = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; }
};
const listeners = new Set();
const save = (state) => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* full: the reminder is what is lost */ }
    listeners.forEach(fn => fn());
};

/** Hears of changes to what backupState() says. Returns how to stop. */
export function followBackup(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

/** Starts noting changes. After the app's own start: what hydration writes is not anybody's change. */
export function watchBackups() {
    device.onWrite((changes) => {
        if (!changes.some(c => onlyHere(c.key[0]))) return;
        const now = Date.now();
        const state = read();
        save({ ...state, since: state.since ?? now, last: now });
    });
}

/** Whether a file written now would hold this person's work: not from a database never read. */
export const canBackUp = () => device.readable();

/** Whether this person's work is published: then a file holds less than the database does. */
export const inDatabase = () => repository.isExpert() && repository.canSignIn();
export const NO_BACKUP = 'This browser\'s storage could not be read, so a file would not hold your saved work. Reload the page first.';

/** A file holding everything was downloaded. */
export const noteBackup = () => save({ at: Date.now() });
/** What is here came out of a file, so a file holds it. */
export const noteImported = () => save({ at: read().at });
export const notNow = () => save({ ...read(), quiet: Date.now() });
export const forgetBackups = () => {
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
};

/**
 * `at`: when the last download was started. `due`: since when there is work a
 * file does not hold, once that is worth saying; otherwise null.
 */
export function backupState(now = Date.now()) {
    const { at = null, since, last = 0, quiet } = read();
    // "Not now" lasts a week, and after it only something new brings the line back.
    const hushed = quiet && (now - quiet < QUIET || last <= quiet);
    // Signed in, the work is in the database, whatever was noted here before.
    return { at, due: !inDatabase() && now - since > DAY && !hushed ? since : null };
}
