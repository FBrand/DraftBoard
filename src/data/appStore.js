/**
 * The app's layered store, alongside the repository.
 *
 * A collection belongs to exactly one of the two: read through both it would
 * have two caches over one backend, and they would drift. Served from here:
 * evaluations, and a season's prospects, stages and setup.
 *
 * It shares the repository's ADAPTER rather than building its own. Two adapter
 * instances would be two separate stores against a memory backend, and the
 * unit suite runs on memory — the divergence would show up as tests passing
 * for the wrong reason.
 */
import { repository } from './repository';
import { createStore } from './store';
import { fromLegacyAdapter } from './contract';
import { onReset } from './storeRegistry';

/**
 * Built on FIRST USE, not at module scope.
 *
 * `createStore(fromLegacyAdapter(repository.adapter))` needs the repository
 * INITIALISED, not merely imported, and there is a cycle that makes the
 * difference matter: data/backend imports utils/auth, which reaches
 * boardRegistry, which reaches a store module, which reaches back here. Whoever
 * happens to be first in that ring gets a `repository` that is still undefined —
 * measured as `Cannot read properties of undefined (reading 'adapter')` across
 * most of the suite the moment a second collection moved across.
 *
 * A getter defers the question until somebody actually reads or writes, which is
 * always after every module in the ring has finished evaluating. The proxy keeps
 * the call sites unchanged: `store.ready(...)` still reads as a store.
 */
let instance = null;
// A layered adapter already holds a store; a second one over it would swallow
// every failure twice and keep its own copy of unsent work.
const real = () => (instance ??= repository.adapter.store
    ?? createStore(fromLegacyAdapter(repository.adapter)));

async function write(changes) {
    const numbers = changes.map(c => repository.superseding(c));
    const results = await real().write(changes);
    results.forEach((r) => {
        if (r.outcome === 'stored') return;
        const change = changes.find(c => c.collection === r.collection && c.id === r.id);
        repository.writeFailed(change, r.error, numbers[changes.indexOf(change)]);
    });
    return results;
}

/** Like the repository's: a read that fails is answered with what there is, never thrown. */
const ready = path => real().ready(path).catch(() => real().view(path));

export const store = new Proxy({}, {
    get(_target, prop) {
        if (prop === 'write') return write;
        if (prop === 'ready') return ready;
        const value = real()[prop];
        return typeof value === 'function' ? value.bind(real()) : value;
    },
    has(_target, prop) { return prop in real(); },
});

/** Drops the instance, so a test can point it at a fresh adapter. */
export function resetStore() { instance = null; }

// Registered rather than imported by the suite: see storeRegistry for why.
onReset(resetStore);
