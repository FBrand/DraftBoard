/**
 * Every localStorage key the app owns — in ONE place.
 *
 * There were two lists: one in appSession.js for the export bundle, one in
 * appInit.js for a clean slate. Both were hand-maintained, and both rotted the
 * moment keys stopped being fixed strings. A board's key became
 * `scouting_board_v1__<board id>`, which no literal list can name, and the
 * lists went on confidently enumerating `scouting_overlay_v1__dan`. The result
 * was silent: exporting a session produced a file with no scouting boards in
 * it at all, and a clean slate left the boards behind.
 *
 * So the families that grow are matched by PREFIX rather than named. That
 * keeps the property the explicit list was there for — an import can only
 * write keys the app owns, never inject unrelated ones — while surviving keys
 * that don't exist until a board or a collection does.
 */

/** Fixed keys, one per thing. */
const EXACT = [
    'own_season_v1',           // the season a visitor works in
    'draft_board_view',        // last active tab
    'draft_board_focus',       // Draft's focus-mode toggle
    'athletic_matrix_url',     // configurable Athletic Matrix link (appLinks.js)
    'position_value_v1',       // appSettings.js
    'session_team_v1',         // appSettings.js
    'viewed_season_v1',        // which season is open (boardRegistry.js)
];

/**
 * What a session file may name besides those: the data itself, which is kept in
 * the device store (data/device.js). See appSession.js for the names.
 */
const DATA = ['db_', 'own_draft_', 'pending_writes_v1'];

// How the screen was left: of no use in another browser, so in no backup file.
const SCREEN = ['draft_board_view', 'draft_board_focus'];

/** A setting a backup file carries, as opposed to data. */
export const isSettingKey = key => EXACT.includes(key) && !SCREEN.includes(key);

/** Whether the app owns this name, and may therefore take it from a file. */
export function isOwnedKey(key) {
    return EXACT.includes(key) || DATA.some(p => key.startsWith(p));
}

/** Settings taken from a file. One that cannot be kept is at its default. */
export function writeSettings(entries) {
    entries.forEach(([key, value]) => {
        try { localStorage.setItem(key, value); } catch { /* full */ }
    });
}

/** The settings PRESENT right now. */
export function ownedKeys() {
    return EXACT.filter((k) => {
        try { return localStorage.getItem(k) !== null; } catch { return false; }
    });
}

/**
 * Asks the browser not to evict this origin's data.
 *
 * localStorage survives a restart and a reboot, but by default a browser
 * treats it as *evictable*: under disk pressure Chrome may clear it, without
 * warning and without asking. For a tool whose entire state — every board,
 * every evaluation, a whole offseason — lives in localStorage and nowhere
 * else, that is the difference between a bad morning and a lost season.
 *
 * `persist()` asks for the "persistent" bucket instead, which a browser only
 * clears when the user does. Chrome grants it silently for a site the user
 * has engaged with; Firefox may prompt; Safari does not implement it. All
 * three failure modes are fine — this is a best effort on top of a working
 * app, so it never blocks startup and never reports anything.
 *
 * It is NOT a backup. Storage is per ORIGIN, so the same app served from
 * localhost and from a LAN address keeps two entirely separate sets of data,
 * and "clear browsing data" takes the lot either way. Session → Export Full
 * Session is the only copy that survives the browser being wrong.
 */
export function requestPersistentStorage() {
    askToKeep();
}

/** 'granted', 'open' or 'unsupported'. Shows nothing to anybody. */
export async function keptByBrowser() {
    try {
        if (!navigator.storage?.persisted) return 'unsupported';
        return await navigator.storage.persisted() ? 'granted' : 'open';
    } catch {
        return 'unsupported';
    }
}

/** Asks the browser to keep this data: 'granted', 'refused' or 'unsupported'. */
export async function askToKeep() {
    try {
        if (!navigator.storage?.persist) return 'unsupported';
        return await navigator.storage.persist() ? 'granted' : 'refused';
    } catch {
        return 'unsupported';
    }
}
