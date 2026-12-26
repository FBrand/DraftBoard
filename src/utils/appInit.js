import { repository } from '../data/repository';
import { ownedKeys } from './appStorage';
import { device } from '../data/device';
import { forgetBackups } from './backup';

/**
 * Wipes all app data. Callers reload afterwards, and a local build fills the
 * empty store from its snapshot again.
 */
export async function wipeAppData() {
    await device.write(device.records().map(r => ({ key: r.key, gone: true })));
    ownedKeys().forEach(k => {
        try { localStorage.removeItem(k); } catch { /* ignore */ }
    });
    forgetBackups();
    // The repository keeps an in-memory copy, so clearing the keys underneath
    // it is not enough — without this the wiped collections would come
    // straight back from memory.
    repository.invalidate();
}
