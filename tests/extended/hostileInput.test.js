import { describe, it, expect } from 'vitest';
import { csvField, parseCsvLine } from '../../src/utils/csvUtils';
import { readCsv } from '../../src/utils/csvFile';
import { parseRankings } from '../../src/utils/dataParser';
import { safeHttpUrl } from '../../src/utils/appLinks';

/** Random input, the same on every run: the seed is in the test's name when one fails. */
const PIECES = ['a', 'Z', ' ', ',', ';', '"', "'", '=', '+', '-', '@', '\t', '\n', '\r\n', '#', ':', '1', 'é', '💥',
    '\u0000', '\uFEFF', '__proto__', 'constructor', 'name', 'position', 'school'];
const random = (seed) => {
    let s = seed;
    return n => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor((s / 2147483648) * n); };
};
const junk = (next, length) => Array.from({ length: next(length) }, () => PIECES[next(PIECES.length)]).join('');
const SEEDS = Array.from({ length: 500 }, (_, i) => i + 1);

describe('a file of nonsense', () => {
    it.each(SEEDS)('is read or refused, never crashes (seed %i)', (seed) => {
        const next = random(seed);
        const text = `name,position,school\n${junk(next, 200)}`;
        const read = readCsv(text);
        expect(Array.isArray(read.rows)).toBe(true);
        expect(() => parseRankings(text)).not.toThrow();
        expect({}.name).toBeUndefined();
        expect({}.position).toBeUndefined();
    });

    it('of a large size is read in reasonable time', () => {
        const text = `name,position,school\n${'Some Player,QB,Iowa\n'.repeat(50_000)}`;
        const started = Date.now();
        expect(readCsv(text).rows).toHaveLength(50_001);
        expect(Date.now() - started).toBeLessThan(10_000);
    });

    it('with a quote never closed keeps the lines after it', () => {
        const read = readCsv('name,school\n"Broken,Iowa\nNext One,Ohio');
        expect(read.rows).toHaveLength(3);
        expect(read.problems).toHaveLength(1);
    });
});

describe('a value written and read back', () => {
    it.each(SEEDS)('comes back as it was (seed %i)', (seed) => {
        // One line, as every field of ours but remarks is.
        const value = junk(random(seed), 12).replace(/[\r\n]/g, ' ');
        // A ' before a formula sign is how the file marks one: see the next test.
        if (/^'[=+\-@]./s.test(value)) return;
        expect(parseCsvLine(csvField(value))).toEqual([value]);
    });

    it.each(["'=a", "'+1a", "'-x", "'@b"])('keeps its own apostrophe: %s', (value) => {
        expect(parseCsvLine(csvField(value))).toEqual([value]);
    });
});

describe('a link somebody set', () => {
    it.each([
        'javascript:alert(1)', 'JavaScript:alert(1)', ' javascript:alert(1)', 'java\tscript:alert(1)',
        'data:text/html,<script>', 'vbscript:x', 'file:///etc/passwd', '//evil.example', 'evil.example', '', null,
        undefined, {},
    ])('is not followed: %j', value => expect(safeHttpUrl(value)).toBeNull());

    it.each(['http://example.com/a', 'https://example.com/?q=1'])('is followed: %s', value =>
        expect(safeHttpUrl(value)).toBeTruthy());
});
