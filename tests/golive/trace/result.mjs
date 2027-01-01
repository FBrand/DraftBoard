/**
 * What one part of the go-live run says, for GitHub: how many passed, and which red
 * tests are not in REDS.md. Those alone fail the part, and so does a part cut short.
 *
 *   node tests/golive/trace/result.mjs dist-full-logs/browser.log
 */
import { readFileSync } from 'node:fs';

const plain = s => s.replace(/\x1b\[[0-9;]*m/g, '').replace(/ @(SPECS|GUIDE):[\w-]+/g, '').replace(/\s+/g, ' ').trim();
const log = readFileSync(process.argv[2], 'utf8').split('\n').map(plain);
const known = new Set(readFileSync(new URL('../REDS.md', import.meta.url), 'utf8').split('\n')
    .filter(l => l.startsWith('- ')).map(l => plain(l.slice(2))));

const red = new Set();
log.forEach((line) => {
    const at = line.match(/^✘ .*tests\/golive\/(\w+)\/(\w+)\.spec\.js:\d+:\d+ › (.*?)( \([\d.]+(ms|s|m)\))?$/);
    if (at) red.add(`${at[1]}/${at[2]} › ${at[3]}`);
});
const fresh = [...red].filter(r => !known.has(r));
const count = word => Number(log.map(l => l.match(new RegExp(`^(\\d+) ${word}\\b`))).filter(Boolean).at(-1)?.[1] ?? 0);

// One notice: GitHub shows only the first few of a step.
const say = (kind, lines) => console.log(`::${kind}::${lines.join('\n').replace(/%/g, '%25').replace(/\n/g, '%0A')}`);
say('notice', [`${count('passed')} passed, ${red.size} red, ${red.size - fresh.length} of them known`, ...[...red].filter(r => known.has(r)).map(r => `known: ${r}`)]);
const errors = name => log.slice(log.findIndex(l => /^\d+\) /.test(l) && l.includes(name.split(' › ').at(-1)))).filter(l => /^(\w*Error|Test timeout|Expected|Received|> \d+ \|)/.test(l)).slice(0, 5);
if (fresh.length) say('error', fresh.flatMap(r => [`NEW: ${r}`, ...errors(r).map(l => `    ${l}`)]));
if (!count('passed') || count('did not run')) say('error', ['This part was cut short or ran nothing.']);
process.exit(fresh.length || !count('passed') || count('did not run') ? 1 : 0);
