/**
 * Keeps the shared-backend and CSV builds' browser storage apart from the others.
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

// Set per deployment (vite.config.js insists); empty keeps the plain names.
const own = import.meta.env.VITE_STORAGE_PREFIX || undefined;
if (own && typeof window !== 'undefined') {
    Object.defineProperty(window, 'localStorage', { value: prefixed(window.localStorage, own), configurable: true });
}
