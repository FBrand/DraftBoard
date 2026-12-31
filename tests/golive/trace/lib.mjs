import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TAGS, ALL } from './map.mjs';

export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
/** Every golive test: {project, file, line, title, tags}. */
export function goliveTests() {
    const out = execFileSync('npx', ['playwright', 'test', '--config', 'playwright.golive.config.js', '--list', '--reporter=json'],
        { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    const tests = [];
    const walk = (suite, titles) => {
        (suite.specs ?? []).forEach(spec => spec.tests.forEach(t => tests.push({
            project: t.projectName, file: spec.file, line: spec.line, title: [...titles, spec.title].join(' › '),
            tags: spec.tags.map(x => x.replace(/^@/, '')),
        })));
        (suite.suites ?? []).forEach(s => walk(s, [...titles, s.title]));
    };
    JSON.parse(out).suites.forEach(s => walk(s, []));
    return tests;
}
/** `SPECS:seasons` and `GUIDE:seasons` are both the workflow `seasons`. */
export const workflows = test => [...new Set(test.tags.map(t => t.replace(/^(SPECS|GUIDE):/, '')))];
export const tagsFor = name => [TAGS[name].spec.length && `@SPECS:${name}`, TAGS[name].guide.length && `@GUIDE:${name}`].filter(Boolean);
export const grepFor = names => `@(SPECS|GUIDE):(${names.join('|')})(?![\\w-])`;
export const specHeadings = () => readFileSync(`${ROOT}docs/SPEC.md`, 'utf8').split('\n').map(l => /^#{2,3} (.*)$/.exec(l)?.[1]).filter(Boolean);
export const guideIds = () => [...readFileSync(`${ROOT}public/USER_GUIDE.md`, 'utf8').matchAll(/^#{1,4} .*\{#([a-z0-9-]+)\}/gm)].map(m => m[1]);
export const sourceFiles = () => git('ls-files', 'src', 'public', 'firestore.rules', 'index.html', 'vite.config.js')
    .filter(f => !/\.(png|csv|svg|ico|jpg)$/.test(f));
export const exists = f => existsSync(ROOT + f);
export { TAGS, ALL };
