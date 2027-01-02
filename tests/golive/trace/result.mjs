/**
 * What one part of the run said, as JSON for report.mjs: how many passed, and every red test
 * with its error. A red one listed in REDS.md carries the finding it belongs to.
 *
 *   node tests/golive/trace/result.mjs <part> dist-full-logs/browser.log result.json
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const [part, from, to] = process.argv.slice(2);
const plain = s => s.replace(/\x1b\[[0-9;]*m/g, '').replace(/ @(SPECS|GUIDE):[\w-]+/g, '').replace(/\s+/g, ' ').trim();
const log = existsSync(from) ? readFileSync(from, 'utf8').split('\n').map(plain) : [];

const known = new Map();
let finding = null;
readFileSync(new URL('../REDS.md', import.meta.url), 'utf8').split('\n').forEach((l) => {
    if (l.startsWith('## ')) finding = l.slice(3);
    else if (l.startsWith('- ')) known.set(plain(l.slice(2)), finding);
});

const SAYS = /^((?:\w*Error|Test timeout|Expected|Received|Locator)\b.*|> \d+ \|.*)/;
/** The lines under "1) … title", up to the next test. */
function errorOf(title) {
    const at = log.findIndex(l => /^\d+\) /.test(l) && l.includes(title));
    if (at < 0) return [];
    const next = log.slice(at + 1).findIndex(l => /^\d+\) /.test(l));
    return log.slice(at + 1, next < 0 ? undefined : at + 1 + next).filter(l => SAYS.test(l) && !l.startsWith('Error Context')).slice(0, 5);
}

const red = new Map();
log.forEach((line) => {
    const m = line.match(/^✘ .*?tests\/([\w/]+)\.spec\.js:\d+:\d+ › (.*?)( \([\d.]+(ms|s|m)\))?$/);
    if (!m) return;
    const test = `${m[1].replace(/^golive\//, '')} › ${m[2]}`;
    red.set(test, { test, finding: known.get(test) ?? null, error: errorOf(m[2]) });
});
const count = word => Number(log.map(l => l.match(new RegExp(`^(\\d+) ${word}\\b`))).filter(Boolean).at(-1)?.[1] ?? 0);

writeFileSync(to, JSON.stringify({
    part, passed: count('passed'), skipped: count('skipped'), red: [...red.values()],
    cut: !count('passed') || count('did not run') > 0,
}));
