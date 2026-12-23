/**
 * The same offseason with a smaller class.
 *
 * Every page load draws the whole board, 500 cards of it, and that was most of
 * what a test cost whatever it was about. This keeps the first `KEEP` players
 * of each board, everybody on a roster and everybody somebody has written
 * about. Tests about size ask for the full class.
 *
 * @param {Record<string, Record<string, object>>} collections path -> id -> document
 */
const KEEP = 40;

export function smallClass(collections) {
    const out = { ...collections };
    const paths = Object.keys(collections);
    const boards = paths.filter(p => /^boards\/.+\/entries$/.test(p));
    const place = e => [e.r ?? 99, e.i ?? 99, e.w ?? 999];
    const order = (a, b) => place(a).map((v, i) => v - place(b)[i]).find(Boolean) ?? 0;

    const cast = new Set(boards.flatMap(path => Object.entries(collections[path])
        .sort(([, a], [, b]) => order(a, b)).slice(0, KEEP).map(([id]) => id)));
    paths.forEach((p) => { const id = p.match(/^evaluations\/([^/]+)\//)?.[1]; if (id) cast.add(id); });
    const rosters = JSON.stringify(paths.filter(p => /^seasons\//.test(p)).map(p => collections[p]));

    const only = (docs, keep) => Object.fromEntries(Object.entries(docs).filter(([id]) => keep(id)));
    boards.forEach((path) => { out[path] = only(collections[path], id => cast.has(id)); });
    out.players = only(collections.players, id => cast.has(id) || rosters.includes(id));
    return out;
}
