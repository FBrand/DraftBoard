/**
 * Keeps the app's small settings usable where the browser blocks storage, and
 * apart from those of other apps on the same address.
 *
 * Deployments in folders of one origin share one localStorage: a reset or a
 * session import in one deleted the others' data. Each names its storage after
 * its folder. Imported first in main.jsx, before anything reads storage.
 */

/** The folder an address is served from, however the link to it was written. */
export function folderName(pathname) {
    let path = pathname;
    try { path = decodeURIComponent(pathname); } catch { /* as typed */ }
    return path.replace(/[^/]*$/, '').split('/').filter(Boolean).join('/');
}

export const storageName = folderName(globalThis.location?.pathname ?? '/');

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

// At the top of an address the plain names are kept.
const own = storageName ? `${storageName}:` : undefined;
if (typeof window !== 'undefined') {
    const real = usableStorage(window);
    let blocked = false;
    try { blocked = real !== window.localStorage; } catch { blocked = true; }
    if (own || blocked) {
        Object.defineProperty(window, 'localStorage', { value: own ? prefixed(real, own) : real, configurable: true });
    }
}
