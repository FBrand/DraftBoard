/** Fails when the map, the tags and the code have drifted apart. node tests/golive/trace/check.mjs */
import { TAGS, ALL, goliveTests, workflows, specHeadings, guideIds, sourceFiles, exists } from './lib.mjs';

const wrong = [];
const tests = goliveTests(), spec = specHeadings(), guide = guideIds();
for (const t of tests) {
    if (!t.tags.length) wrong.push(`test without a tag: ${t.file}:${t.line} ${t.title}`);
    for (const w of workflows(t)) if (!TAGS[w]) wrong.push(`unknown tag ${w}: ${t.file}:${t.line}`);
}
const mapped = new Set(ALL);
for (const [name, tag] of Object.entries(TAGS)) {
    if (!tests.some(t => workflows(t).includes(name))) wrong.push(`tag without a test: ${name}`);
    for (const h of tag.spec) if (!spec.includes(h)) wrong.push(`${name}: no SPEC heading "${h}"`);
    for (const id of tag.guide) if (!guide.includes(id)) wrong.push(`${name}: no guide heading {#${id}}`);
    for (const f of [...tag.src, ...tag.other]) if (!exists(f)) wrong.push(`${name}: no file ${f}`);
    tag.src.forEach(f => mapped.add(f));
}
for (const f of ALL) if (!exists(f)) wrong.push(`ALL: no file ${f}`);
for (const f of sourceFiles()) if (!mapped.has(f)) wrong.push(`source file without a tag: ${f}`);
const listed = new Set(Object.values(TAGS).flatMap(t => t.other));
for (const dir of ['fast', 'shared', 'rules', 'unit']) {
    const { git } = await import('./lib.mjs');
    for (const f of git('ls-files', `tests/${dir}`)) if (/\.(spec|test)\.js$/.test(f) && !listed.has(f)) wrong.push(`test file in no tag: ${f}`);
}
console.log(wrong.join('\n') || `ok: ${tests.length} tests, ${Object.keys(TAGS).length} tags`);
process.exit(wrong.length ? 1 : 0);
