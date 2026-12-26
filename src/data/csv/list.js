/**
 * Which files the data folder holds. A web folder cannot be listed, so either a
 * file in it names them (`index`) or the host is asked in its own way
 * (`github`). Each answers [{path, url}]; another host is one more function.
 */

export const TIMEOUT = 15_000;
const SEEN = 'csv_file_list';

export async function getText(get, url) {
    const res = await get(url, { cache: 'no-cache', signal: AbortSignal.timeout(TIMEOUT) });
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
    return decoded(await res.arrayBuffer());
}

/** UTF-8, or what a German Excel writes as plain "CSV". */
function decoded(bytes) {
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
        return new TextDecoder('windows-1252').decode(bytes);
    }
}

/** A relative path inside the folder, and nothing else. */
const inside = path => !!path && !/^[/\\]|:|(^|\/)\.\.(\/|$)|\\/.test(path);
const encoded = path => path.split('/').map(encodeURIComponent).join('/');

async function index(get, address) {
    const base = new URL(address.endsWith('/') ? address : `${address}/`, globalThis.document?.baseURI);
    const text = await getText(get, new URL('index.txt', base).href);
    return text.split(/\r?\n/).map(line => line.trim().replace(/^\.\//, ''))
        .filter(line => !line.startsWith('#') && inside(line))
        .map(path => ({ path, url: new URL(encoded(path), base).href }));
}

/** `owner/repo/branch[/folder]`: the whole tree in one request, the files from raw. */
async function github(get, address) {
    const [owner, repo, branch, ...folder] = address.replace(/^\/+|\/+$/g, '').split('/');
    const root = folder.length ? `${folder.join('/')}/` : '';
    let paths;
    try {
        const tree = JSON.parse(await getText(get,
            `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`));
        paths = tree.tree.filter(e => e.type === 'blob' && e.path.startsWith(root))
            .map(e => e.path.slice(root.length)).filter(p => /\.csv$/i.test(p));
        try { localStorage.setItem(SEEN, JSON.stringify({ address, paths })); } catch { /* full */ }
    } catch (err) {
        // Refused (60 an hour per address) or unreachable: the list seen last.
        let seen = null;
        try { seen = JSON.parse(localStorage.getItem(SEEN) || 'null'); } catch { /* unreadable */ }
        if (seen?.address !== address) throw err;
        paths = seen.paths;
    }
    return paths.filter(inside).map(path => ({
        path, url: `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(branch)}/${encoded(root + path)}`,
    }));
}

export const LISTINGS = { index, github };
