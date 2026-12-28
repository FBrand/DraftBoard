/**
 * Settings that are the same for everybody (SPEC §8), kept in the store.
 *
 * Bound at boot by data/settingsBinding. Unbound, and for a value nobody has
 * set in the store, this browser's own copy answers. Holds no imports, so the
 * modules that read settings stay free of the data layer.
 */
let source = null;
const listeners = new Set();

export function settingsChanged() {
    listeners.forEach(fn => fn());
}

export function onSettingsChange(fn) {
    listeners.add(fn);
}

export function bindSettings(next) {
    source = next;
    settingsChanged();
}

/** The store's own value, never this browser's copy. */
export const readShared = key => source?.get(key);

export function readSetting(key) {
    const shared = readShared(key);
    if (shared !== undefined && shared !== null) return shared;
    try { return localStorage.getItem(key); } catch { return null; }
}

/** `null` puts the setting back to its default. */
export function writeSetting(key, value) {
    try {
        if (value === null || !source) {
            if (value === null) localStorage.removeItem(key);
            else localStorage.setItem(key, value);
        }
    } catch { /* ignore */ }
    source?.set(key, value);
}
