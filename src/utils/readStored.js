/**
 * Reads JSON this app stored. Text that will not parse is not "nothing there":
 * the next save would overwrite it, so a copy is put aside and somebody told.
 */
const damaged = new Set();
const listeners = new Set();

export function readStored(key) {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    try {
        return JSON.parse(raw);
    } catch {
        if (!damaged.has(key)) {
            damaged.add(key);
            try { localStorage.setItem(`damaged_${key}`, raw); } catch { /* full: nothing more can be kept */ }
            listeners.forEach(fn => fn(key));
        }
        return null;
    }
}

/** Also told of what was found damaged before it asked. Returns an unsubscribe. */
export function onDamaged(fn) {
    listeners.add(fn);
    damaged.forEach(fn);
    return () => listeners.delete(fn);
}
