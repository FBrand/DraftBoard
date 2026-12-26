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

    async function build() {
        const problems = [];
        let files = {};
        try {
            const list = await LISTINGS[listing](get, address);
            const texts = await Promise.all(list.filter(f => /\.csv$/i.test(f.path)).map(async (file) => {
                try {
                    return [file.path, await getText(get, file.url)];
                } catch (err) {
                    problems.push({ file: file.path, line: null, text: `Could not be read (${err.message}).` });
                    return null;
                }
            }));
            files = Object.fromEntries(texts.filter(Boolean));
        } catch (err) {
            console.warn(`Could not read the data at ${address}.`, err.message);
            problems.push({ file: null, line: null, fatal: true, text: `Could not read the data at ${address}. Reload to try again.` });
        }
        // Loaded here and not at the top: the readers import the player
        // registry, which imports the repository, which imports the backends.
        const { compile } = await import('./compile');
        const out = compile(files);
        out.problems.unshift(...problems);
        return out;
    }
    const data = () => (built ??= build().catch((err) => { built = null; throw err; }));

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
            /** The one message when nothing could be read, or null. */
            failure: async () => (await data()).problems.find(p => p.fatal)?.text ?? null,
        },
    };
}
