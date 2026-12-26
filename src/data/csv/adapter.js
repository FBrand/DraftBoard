/**
 * The CSV backend: the data folder's files, read once per page load and made
 * into documents. It only reads; what a visitor changes stays in the layer the
 * store keeps in the browser.
 */
import { LISTINGS, getText } from './list';

/**
 * @param {object} options
 * @param {string} options.address   the folder (`index`) or owner/repo/branch[/folder] (`github`)
 * @param {'index'|'github'} [options.listing]
 * @param {() => string} options.identity  who this browser is
 * @param {Function} [options.fetch]
 */
export function createCsvAdapter({ address, listing = 'index', identity, fetch: get = (...args) => globalThis.fetch(...args) }) {
    let built = null;
    let duplicates = null;
    const scopes = new Map();

    /** A file that is there but did not arrive is asked for once more. */
    const fetched = async (url) => {
        try {
            return await getText(get, url);
        } catch (err) {
            if (err.status === 404) throw err;
            return getText(get, url);
        }
    };

    async function build() {
        const problems = [];
        let files = {};
        try {
            const list = await LISTINGS[listing](get, address);
            const texts = await Promise.all(list.filter(f => /\.csv$/i.test(f.path)).map(async (file) => {
                try {
                    return [file.path, await fetched(file.url)];
                } catch (err) {
                    // Listed and not there is for whoever keeps the files; anything
                    // else leaves a hole that whoever is looking should know of.
                    problems.push({ file: file.path, line: null, text: `Could not be read (${err.message}).`, missed: err.status !== 404 });
                    return null;
                }
            }));
            files = Object.fromEntries(texts.filter(Boolean));
        } catch (err) {
            console.warn(`Could not read the data at ${address}.`, err.message);
            problems.push({ file: null, line: null, fatal: true, text: `Could not read the data at ${address}. Reload to try again.` });
        }
        let out;
        try {
            // Loaded here and not at the top: the readers import the player
            // registry, which imports the repository, which imports the backends.
            const { compile } = await import('./compile');
            out = compile(files);
        } catch (err) {
            console.warn('Could not make sense of the data.', err);
            out = { collections: {}, seen: new Map(), problems: [{ file: null, line: null, fatal: true, text: `Could not make sense of the data at ${address}.` }] };
        }
        out.problems.unshift(...problems);
        return out;
    }
    // Once per page, failed or not: every collection asks.
    const data = () => (built ??= build());

    async function load(path) {
        const { collections } = await data();
        const docs = collections[path] ?? {};
        const scope = scopes.get(path);
        if (!scope) return { ...docs };
        const [field, value] = scope;
        return Object.fromEntries(Object.entries(docs).filter(([, doc]) => doc[field]?.includes(value)));
    }

    const unwritable = async () => { throw new Error('The data files cannot be written.'); };

    return {
        name: 'csv',
        load,
        set: unwritable,
        remove: unwritable,
        commit: unwritable,
        /** As with a shared store: one season's players are loaded, not all of them. */
        scope(path, field, value) {
            if (field) scopes.set(path, [field, value]);
            else scopes.delete(path);
        },
        /** The files are somebody else's and do not change under an open page: one answer. */
        watch(path, onChange, onError) {
            let stopped = false;
            load(path).then(
                (docs) => { if (!stopped) onChange(docs); },
                (err) => { if (!stopped) onError?.(err); },
            );
            return () => { stopped = true; };
        },
        identity,
        isExpert: () => false,
        /** What is wrong with the files, for the screen to say. */
        report: {
            async list() {
                const out = await data();
                duplicates ??= (await import('./duplicates')).likelyDuplicates(out);
                return [...out.problems, ...duplicates];
            },
            /** The one message for whoever is looking, when something is missing. */
            async failure() {
                const { problems } = await data();
                const fatal = problems.find(p => p.fatal);
                if (fatal) return fatal.text;
                const missed = problems.filter(p => p.missed).map(p => p.file);
                return missed.length ? `Some data could not be read (${missed.join(', ')}). Reload to try again.` : null;
            },
        },
    };
}
