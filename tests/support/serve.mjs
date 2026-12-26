/**
 * Serves one build to every worker, each on a Firestore project of its own.
 *
 *   node tests/support/serve.mjs dist-full-fb 4184
 *
 * The project id is compiled in, so `http://w3.localhost:4184` answers with the
 * same build naming `demo-w3`. Tests then run side by side without seeing each
 * other's writes. Any other host gets the build as it is.
 */
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';

const [dir, port] = process.argv.slice(2);
const root = resolve(dir);
const TYPES = {
    '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json',
    '.svg': 'image/svg+xml', '.txt': 'text/plain', '.md': 'text/plain', '.csv': 'text/csv; charset=utf-8', '.mp3': 'audio/mpeg', '.png': 'image/png',
};
const held = new Map();

function body(file, worker) {
    const key = `${worker}:${file}`;
    if (!held.has(key)) {
        const raw = readFileSync(file);
        const type = extname(file);
        if (type === '.js' && worker) held.set(key, raw.toString('utf8').replaceAll('demo-draftboard', `demo-${worker}`));
        // The web font is somebody else's server, which the tests cannot reach.
        else if (type === '.css') held.set(key, raw.toString('utf8').replace(/@import\s*(?:url\()?(["'])https:.*?\1\)?[^;]*;/g, ''));
        else held.set(key, raw);
    }
    return held.get(key);
}

createServer((req, res) => {
    const worker = req.headers.host?.match(/^(w\d+)\.localhost/)?.[1] ?? null;
    let file = join(root, decodeURIComponent(req.url.split('?')[0]));
    if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) {
        if (extname(file)) { res.writeHead(404); res.end(); return; }
        file = join(root, 'index.html');
    }
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'max-age=600' });
    res.end(body(file, worker));
}).listen(Number(port), () => console.log(`serving ${root} on ${port}`));
