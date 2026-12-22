/**
 * Keeps the shared-backend build's browser storage apart from the others.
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

/** Files only a shared-backend build ever wrote, so they are safe to move. */
export function adopt(real, prefix) {
    ['db_own_firebase_v1', 'db_own_store(firebase)_v1'].forEach((key) => {
        const held = real.getItem(key);
        if (held === null || real.getItem(prefix + key) !== null) return;
        real.setItem(prefix + key, held);
        real.removeItem(key);
    });
}

if (import.meta.env.VITE_BACKEND === 'firebase' && typeof window !== 'undefined') {
    const real = window.localStorage;
    try { adopt(real, 'fb:'); } catch { /* a full quota leaves them where they are */ }
    Object.defineProperty(window, 'localStorage', { value: prefixed(real, 'fb:'), configurable: true });
}
