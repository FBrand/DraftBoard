import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const sources = dir => readdirSync(dir, { recursive: true })
    .filter(f => /\.jsx?$/.test(f))
    .map(f => [`${dir}/${f}`, readFileSync(`${dir}/${f}`, 'utf8')]);

const offending = (dir, pattern) => sources(dir).filter(([, text]) => pattern.test(text)).map(([file]) => file);

describe('layering', () => {
    it('keeps components out of the data layer', () => {
        expect(offending('src/components', /(from |import\()['"](\.\.\/)+data\//)).toEqual([]);
    });

    it('leaves identity and entries to the domain', () => {
        expect(offending('src/components', /\b(resolveAll|readEntries|byId)\(/)).toEqual([]);
    });

    it('asks no backend for its name', () => {
        expect(offending('src', /\b(adapter|remote)\.name\b/)).toEqual([]);
    });

    it('keeps the sign-in code out of the data layer', () => {
        // A static import is what would close the cycle; loading it later does not.
        expect(offending('src/data', /from ['"](\.\.\/)+utils\/auth['"]/)).toEqual([]);
    });

    // Without it nobody answers data/who.js, and every write stays the visitor's.
    it('loads the sign-in code with the app', () => {
        const seen = new Set();
        const walk = (file) => {
            seen.add(file);
            for (const [, spec] of readFileSync(file, 'utf8').matchAll(/^\s*import\s(?:[^'"]*?from\s+)?['"](\.[^'"]+)['"]/gm)) {
                const base = join(dirname(file), spec);
                const next = [base, `${base}.js`, `${base}.jsx`].find(f => /\.jsx?$/.test(f) && existsSync(f));
                if (next && !seen.has(next)) walk(next);
            }
        };
        walk('src/main.jsx');
        expect([...seen]).toContain('src/utils/auth.js');
    });

    it('has no modules that import each other in a circle', () => {
        const files = sources('src').map(([file]) => file);
        const imports = file => [...readFileSync(file, 'utf8')
            .matchAll(/^\s*(?:import|export)\s(?:[^'";]*?from\s+)?['"](\.[^'"]+)['"]/gm)]
            .map(([, spec]) => {
                const base = join(dirname(file), spec);
                return [base, `${base}.js`, `${base}.jsx`].find(f => files.includes(f));
            })
            .filter(Boolean);

        const done = new Set();
        const circles = [];
        const walk = (file, path) => {
            if (path.includes(file)) { circles.push([...path.slice(path.indexOf(file)), file].join(' -> ')); return; }
            if (done.has(file)) return;
            imports(file).forEach(next => walk(next, [...path, file]));
            done.add(file);
        };
        files.forEach(file => walk(file, []));
        expect(circles).toEqual([]);
    });

    it('never has the data layer reach up into components', () => {
        expect(offending('src/data', /components\//)).toEqual([]);
    });
});

// The user: "backends supply a bool signin possible value, app does not know,
// what backend it uses". Only the store layer may ask what a store does.
describe('the app does not know which backend it uses', () => {
    const MAY_ASK = /^src\/data\/(backend|repository|layeredAdapter|memoryAdapter|firebaseAdapter|firebaseApp|restored)\.js$|^src\/data\/csv\//;

    it('asks no backend name and no "is it shared" outside the store layer', () => {
        const asked = sources('src')
            .filter(([file, text]) => !MAY_ASK.test(file)
                && /\b(backendName|isLive|isShared|isSharedBuild|VITE_BACKEND)\b|adapter\.watch/.test(text))
            .map(([file]) => file);
        expect(asked).toEqual([]);
    });
});
