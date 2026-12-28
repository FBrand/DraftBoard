/**
 * What earlier backup files read, so that the next one reads only what is not
 * here. A database of its own: the app's is loaded whole at every start.
 */
import { storageName } from './storagePrefix';
import { indexedBacking } from './indexedBacking';

const backing = indexedBacking(`draftboard-copy_${storageName}`);

export const backupCopy = {
    async read() {
        try { return (await backing.read('copy'))?.doc ?? null; } catch { return null; }
    },
    /** A copy that cannot be kept costs reads next time, nothing else. */
    async write(doc) {
        try { await backing.write([{ key: 'copy', v: Date.now(), doc }]); } catch { /* ignore */ }
    },
    async clear() {
        try { await backing.write([{ key: 'copy', gone: true }]); } catch { /* ignore */ }
    },
};
