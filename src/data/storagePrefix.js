/**
 * Keeps the app's small settings usable where the browser blocks storage, and the shared-backend and CSV builds' browser storage apart from the others.
 *
 * Every deployment lives on one origin, so they share one localStorage: a reset
 * or a session import in one deleted the others' data. Imported first in
 * main.jsx, before anything reads storage.
 */
export function prefixed(real, prefix) {
    const own = () => {
        const keys = [];
        for (let i = 0; i < real.length; i += 1) {
            const key = real.key(i);
            if (key?.startsWith(prefix)) keys.push(key);
        }
        return keys;
    };
    return {
        getItem: key => real.getItem(prefix + key),
        setItem: (key, value) => real.setItem(prefix + key, value),
        removeItem: key => real.removeItem(prefix + key),
        clear: () => own().forEach(key => real.removeItem(key)),
        key: i => own()[i]?.slice(prefix.length) ?? null,
        get length() { return own().length; },
    };
}

/** Where the browser gives none: kept for this page only, so that nothing has to guard each read. */
function forThisPage() {
    const held = new Map();
    return {
        getItem: key => held.get(key) ?? null,
        setItem: (key, value) => { held.set(key, String(value)); },
        removeItem: key => { held.delete(key); },
        clear: () => held.clear(),
        key: i => [...held.keys()][i] ?? null,
        get length() { return held.size; },
    };
}

/** The browser's own, or the stand-in: reading the property itself throws where it is blocked. */
export function usableStorage(window) {
    try {
        const real = window.localStorage;
        real.getItem('probe');
        return real;
    } catch {
        return forThisPage();
    }
}

// Set per deployment (vite.config.js insists); empty keeps the plain names.
const own = import.meta.env.VITE_STORAGE_PREFIX || undefined;
if (typeof window !== 'undefined') {
    const real = usableStorage(window);
    let blocked = false;
    try { blocked = real !== window.localStorage; } catch { blocked = true; }
    if (own || blocked) {
        Object.defineProperty(window, 'localStorage', { value: own ? prefixed(real, own) : real, configurable: true });
    }
}
