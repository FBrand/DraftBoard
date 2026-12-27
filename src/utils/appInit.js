import { repository } from '../data/repository';
import { ownedKeys } from './appStorage';
import { device } from '../data/device';
import { forgetBackups } from './backup';
import { backToLive } from '../data/restored';

/**
 * Throws away everything this browser keeps of its own. Callers reload
 * afterwards and see what is published.
 */
export async function wipeAppData() {
    await repository.replaceOwn(device.records().map(r => ({ key: r.key, gone: true })));
    ownedKeys().forEach(k => {
        try { localStorage.removeItem(k); } catch { /* ignore */ }
    });
    forgetBackups();
    await backToLive();
    // The repository keeps an in-memory copy, so clearing the keys underneath
    // it is not enough — without this the wiped collections would come
    // straight back from memory.
    repository.invalidate();
}
