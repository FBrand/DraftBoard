import { repository } from '../data/repository';
import { ownedKeys } from './appStorage';

/**
 * Wipes all app data. Callers reload afterwards, and a local build fills the
 * empty store from its snapshot again.
 */
export function wipeAppData() {
    ownedKeys().forEach(k => {
        try { localStorage.removeItem(k); } catch { /* ignore */ }
    });
    // The repository keeps an in-memory copy, so clearing the keys underneath
    // it is not enough — without this the wiped collections would come
    // straight back from memory.
    repository.invalidate();
}
