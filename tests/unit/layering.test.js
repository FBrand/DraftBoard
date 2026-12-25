import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';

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

    it('never has the data layer reach up into components', () => {
        expect(offending('src/data', /components\//)).toEqual([]);
    });
});
