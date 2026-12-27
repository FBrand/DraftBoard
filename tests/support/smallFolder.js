/**
 * The example folder with a smaller class, made from data-example/ as it is.
 *
 * Every page load draws the whole board, and that was most of what a test cost
 * whatever it was about. This keeps the first `KEEP` lines of each board,
 * everybody on a roster and everybody somebody has written about. The picks stay
 * whole, so that the draft is as finished as it is. Tests about size ask for the
 * full folder.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = 'data-example';
const KEEP = 40;

/** A file's lines, a quoted cell's own line breaks kept with it. */
function lines(text) {
    const out = [];
    let open = '';
    for (const line of text.split('\n')) {
        open = open ? `${open}\n${line}` : line;
        if ((open.split('"').length - 1) % 2 === 0) { out.push(open); open = ''; }
    }
    return out;
}
const idOf = line => line.slice(0, line.indexOf(','));
const isPlayer = line => idOf(line).startsWith('p_');

let made = null;
export function smallFolder() {
    if (made) return made;
    const files = Object.fromEntries(readdirSync(ROOT, { recursive: true }).map(String)
        .filter(f => /\.csv$/i.test(f)).map(f => [f, lines(readFileSync(join(ROOT, f), 'utf8'))]));
    const cast = new Set();
    Object.entries(files).forEach(([name, rows]) => {
        const players = rows.filter(isPlayer);
        if (/\/boards\//.test(name)) {
            players.slice(0, KEEP).forEach(r => cast.add(idOf(r)));
            players.filter(r => r.includes('Remarks:')).forEach(r => cast.add(idOf(r)));
        }
        if (/(roster|fa_candidates)\.csv$/.test(name)) players.forEach(r => cast.add(idOf(r)));
    });
    const text = Object.fromEntries(Object.entries(files)
        .map(([name, rows]) => [name, rows.filter(r => name.endsWith('picks.csv') || !isPlayer(r) || cast.has(idOf(r))).join('\n')]));
    made = { cast: [...cast], text };
    return made;
}

/** Has the page read the small folder in place of the full one. */
export async function serveSmall(page) {
    const { text } = smallFolder();
    await page.addInitScript(() => sessionStorage.setItem('test_small', '1'));
    await page.route('**/data/**/*.csv', (route) => {
        const name = decodeURIComponent(new URL(route.request().url()).pathname.split('/data/')[1]);
        return name in text ? route.fulfill({ body: text[name], contentType: 'text/csv; charset=utf-8' }) : route.continue();
    });
}
