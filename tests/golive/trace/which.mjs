/**
 * Which tests a change concerns, and the commands that run them.
 *   node tests/golive/trace/which.mjs                  what is changed and not committed
 *   node tests/golive/trace/which.mjs --base <ref>     what differs from <ref>
 *   node tests/golive/trace/which.mjs <file|tag> ...   these files or workflows
 *   node tests/golive/trace/which.mjs --times          minutes per workflow
 * Add --list to see the golive tests by name.
 */
import { readFileSync } from 'node:fs';
import { TAGS, ALL, ROOT, git, goliveTests, workflows, grepFor, sourceFiles } from './lib.mjs';

const WORKERS = 3, LIMIT = 8;   // minutes one command may take
const times = JSON.parse(readFileSync(new URL('times.json', import.meta.url)));
const seconds = t => times[`${t.project} ${t.file.replace(/^.*\//, '')} ${t.title}`] ?? 10;
const minutes = list => list.reduce((n, t) => n + seconds(t), 0) / WORKERS / 60;

const args = process.argv.slice(2);
const list = args.includes('--list');
const tests = goliveTests();
if (args.includes('--times')) {
    for (const name of Object.keys(TAGS)) {
        const its = tests.filter(t => workflows(t).includes(name));
        console.log(`${name}\t${its.length} tests\t${minutes(its).toFixed(1)} min`);
    }
    process.exit(0);
}

const base = args.includes('--base') ? args[args.indexOf('--base') + 1] : null;
let asked = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--base');
const from = base ?? 'HEAD';
if (!asked.length) asked = [...git('diff', '--name-only', from), ...git('ls-files', '--others', '--exclude-standard', 'src', 'public', 'tests')];

/** The workflows whose heading stands over a changed line of a document. */
function headingsChanged(file) {
    const lines = readFileSync(ROOT + file, 'utf8').split('\n');
    const found = new Set();
    for (const hunk of git('diff', '-U0', from, '--', file).filter(l => l.startsWith('@@'))) {
        const [, start, count = '1'] = /\+(\d+)(?:,(\d+))?/.exec(hunk);
        for (let n = +start - 1; n < +start - 1 + Math.max(+count, 1); n++) {
            let i = Math.min(n, lines.length - 1);
            while (i >= 0 && !/^#{1,4} /.test(lines[i])) i--;
            const text = (lines[i] ?? '').replace(/^#+ /, '');
            const id = /\{#([a-z0-9-]+)\}/.exec(text)?.[1];
            for (const [name, tag] of Object.entries(TAGS)) {
                if (file.endsWith('SPEC.md') ? tag.spec.includes(text) : tag.guide.includes(id)) found.add(name);
            }
        }
    }
    return [...found];
}

const tags = new Set(), golive = new Set(), other = new Set(), unknown = [];
let everything = null;
const src = sourceFiles();
for (const a of asked) {
    if (TAGS[a]) { tags.add(a); continue; }
    if (ALL.includes(a)) { everything = a; continue; }
    if (a === 'docs/SPEC.md' || a === 'public/USER_GUIDE.md') { headingsChanged(a).forEach(t => tags.add(t)); if (a.startsWith('docs')) continue; }
    if (/^tests\/golive\/.*\.spec\.js$/.test(a)) { tests.filter(t => a.endsWith(`${t.project}/${t.file.replace(/^.*\//, '')}`)).forEach(t => golive.add(t)); continue; }
    if (/^tests\/(fast|shared|rules|unit)\/.*\.(spec|test)\.js$/.test(a)) { other.add(a); continue; }
    const its = Object.entries(TAGS).filter(([, t]) => t.src.includes(a)).map(([n]) => n);
    its.forEach(t => tags.add(t));
    if (!its.length && (src.includes(a) || /^(src|tests)\//.test(a))) unknown.push(a);
}
// A file nobody mapped is not guessed at.
if (unknown.length) everything = `${unknown.join(', ')} (not in the map)`;
if (everything) Object.keys(TAGS).forEach(t => tags.add(t));
tests.filter(t => workflows(t).some(w => tags.has(w))).forEach(t => golive.add(t));
for (const name of tags) TAGS[name].other.forEach(f => other.add(f));

if (!golive.size && !other.size) { console.log('No test concerned.'); process.exit(0); }
if (everything) console.log(`ALL: ${everything} is used everywhere.\n`);
else if (tags.size) console.log(`Workflows: ${[...tags].join(', ')}\n`);
if (golive.size) {
    const all = [...golive], parts = Math.ceil(minutes(all) / LIMIT) || 1;
    console.log(`golive: ${all.length} tests, about ${Math.ceil(minutes(all))} min on ${WORKERS} workers`);
    const by = everything ? '' : tags.size ? ` --grep "${grepFor([...tags])}"` : ` ${[...new Set(all.map(t => `${t.project}/${t.file.replace(/^.*\//, '')}`))].join(' ')}`;
    for (let i = 1; i <= parts; i++) console.log(`  npx playwright test -c playwright.golive.config.js${by}${parts > 1 ? ` --shard=${i}/${parts}` : ''}`);
    if (list) all.forEach(t => console.log(`    ${t.project}/${t.file.replace(/^.*\//, '')}:${t.line} ${t.title}`));
}
const of = dir => everything ? [] : [...other].filter(f => f.startsWith(`tests/${dir}/`)).sort();
for (const [dir, command] of [['unit', 'npx vitest run'], ['rules', 'npx vitest run --config vitest.rules.config.js'],
    ['fast', 'npx playwright test -c playwright.fast.config.js'], ['shared', 'npx playwright test -c playwright.shared.config.js']]) {
    if (everything) console.log(`${dir}: all\n  ${command}`);
    else if (of(dir).length) console.log(`${dir}: ${of(dir).length} files\n  ${command} ${of(dir).join(' ')}`);
}
