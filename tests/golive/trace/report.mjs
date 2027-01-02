/**
 * All parts put together, as the text the pull request shows: every failed test by name.
 * Fails for a failed test that is not listed in REDS.md, and for a part without a result.
 *
 *   node tests/golive/trace/report.mjs <folder of result.json files> <number of parts> report.md
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [folder, wanted, to] = process.argv.slice(2);
const parts = readdirSync(folder, { recursive: true }).filter(f => f.endsWith('.json'))
    .map(f => JSON.parse(readFileSync(join(folder, f), 'utf8')));
const sum = key => parts.reduce((n, p) => n + p[key], 0);
const red = parts.flatMap(p => p.red).sort((a, b) => a.test.localeCompare(b.test));
const fresh = red.filter(r => !r.finding), known = red.filter(r => r.finding);
const cut = parts.filter(p => p.cut).map(p => p.part);
const silent = Number(wanted) - parts.length;
const bad = fresh.length || cut.length || silent;

const out = [`## Tests: ${bad ? '❌' : '✅'} ${fresh.length} new failure${fresh.length === 1 ? '' : 's'}`, '',
    '| passed | failed, new | failed, known | skipped |', '|---:|---:|---:|---:|',
    `| ${sum('passed')} | **${fresh.length}** | ${known.length} | ${sum('skipped')} |`, ''];
if (cut.length) out.push(`**Cut short, so not everything ran:** ${cut.join(', ')}`, '');
if (silent) out.push(`**${silent} part${silent === 1 ? '' : 's'} gave no result.**`, '');
if (fresh.length) {
    out.push('### New failures', '');
    fresh.forEach(({ test, error }) => {
        out.push(`- **${test}**`);
        if (error.length) out.push('  ```', ...error.map(l => `  ${l}`), '  ```');
    });
    out.push('');
}
if (known.length) {
    out.push(`<details><summary>${known.length} known failures, by fault (tests/golive/REDS.md)</summary>`, '');
    [...new Set(known.map(r => r.finding))].sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).forEach((finding) => {
        out.push(`**${finding.replace(/ \(\d+\)/, '')}**`, ...known.filter(r => r.finding === finding).map(r => `- ${r.test}`), '');
    });
    out.push('</details>', '');
}
out.push('Browser tests only. Unit and rules tests are the checks `unit` and `rules`.');
if (process.env.HEAD_SHA) out.push(`Commit ${process.env.HEAD_SHA}`);
writeFileSync(to, out.join('\n'));
process.exit(bad ? 1 : 0);
