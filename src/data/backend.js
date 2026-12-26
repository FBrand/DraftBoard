/**
 * Which store the app is talking to.
 *
 * One build, several backends, chosen at build time because this is a static
 * site with no server to ask. `VITE_BACKEND` picks the adapter and everything
 * above it — the repository, the stores, every view — is unchanged.
 *
 *   local   the browser's own localStorage. The default, and what the app
 *           has always been.
 *   memory  nothing is persisted. Useful for a demo, and the adapter that
 *           proves the seam is real — see memoryAdapter.js.
 *   firebase  Firestore underneath, with this browser overlaid on top — see
 *           storeAdapter.js. Everyone reads the experts' work; an expert
 *           writes to it and everybody else writes over it, locally. Which
 *           of those happens is decided by auth, and enforced by
 *           firestore.rules rather than here.
 *
 *   csv     files in a folder somewhere, read and never written — see
 *           data/csv/. Laid under the same overlay as firebase, so a visitor
 *           has what a signed-out viewer has there.
 *
 * An HTTP backend lands here as one more case. It is absent rather than
 * stubbed: a case that throws is honest, and an import of a library that is
 * not installed is not.
 *
 * Unknown values fall back to local with a warning rather than failing to
 * start. A typo in an environment variable should not produce a white page.
 */
import { localAdapter } from './localAdapter';
import { createMemoryAdapter } from './memoryAdapter';
import { createFirebaseAdapter } from './firebaseAdapter';
import { createStoreAdapter } from './storeAdapter';
import { createCsvAdapter } from './csv/adapter';
import { visitorId } from './csv/visitor';
import { fromLegacyAdapter } from './contract';
import { isExpert, currentUserId } from '../utils/auth';

export const BACKENDS = ['local', 'memory', 'firebase', 'csv'];

export function backendName() {
    const asked = String(import.meta.env?.VITE_BACKEND ?? 'local').trim().toLowerCase();
    if (BACKENDS.includes(asked)) return asked;
    if (asked) {
        console.warn(`VITE_BACKEND="${asked}" is not one of ${BACKENDS.join(', ')} — using local.`);
    }
    return 'local';
}

export function createAdapter(name = backendName()) {
    switch (name) {
        case 'firebase': return createStoreAdapter(
            // auth.js is imported HERE and nowhere below it. The stores ask the
            // repository who is acting; the repository asks the adapter; the
            // adapter was handed these when it was built. That is what keeps
            // boardRegistry — which permissions.js imports, which auth.js
            // imports — from having to import auth.js back and close the cycle.
            fromLegacyAdapter(createFirebaseAdapter({ identity: currentUserId, isExpert })),
            {
                // Asked on every write rather than captured once: signing in
                // happens while the app is running, and a captured answer kept
                // an expert writing locally for a whole session.
                //
                // A write that may not be published is not refused — it is this
                // person's own work, so it goes to the `mine` layer. That is
                // what the overlay adapter was for, and the layer does it with
                // the precedence written down instead of implied by a merge of
                // two anonymous halves.
                canWrite: isExpert,
                onRemoteError: (path, err) => {
                    console.warn(`Could not read ${path} from the shared store.`, err?.code ?? err);
                },
            },
        );
        case 'csv': return createStoreAdapter(
            fromLegacyAdapter(createCsvAdapter({
                address: import.meta.env.VITE_DATA_URL || 'data/',
                listing: import.meta.env.VITE_DATA_LIST === 'github' ? 'github' : 'index',
                identity: visitorId,
            })),
            {
                // Nobody writes the files; every change is this visitor's own.
                canWrite: () => false,
                onRemoteError: (path, err) => console.warn(`Could not read ${path} from the data files.`, err?.message ?? err),
            },
        );
        case 'memory': return createMemoryAdapter();
        case 'local':
        default: return localAdapter;
    }
}
