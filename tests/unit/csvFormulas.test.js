/** A spreadsheet must not read a cell of ours as a formula, and we must read our own files back. */
import { describe, it, expect } from 'vitest';
import { csvField, parseCsvLine } from '../../src/utils/csvUtils';
import { readCsv } from '../../src/utils/csvFile';

describe('a value a spreadsheet would take for a formula', () => {
    it.each(['=1+1', '+SUM(A1)', '-2+3', '@cmd', '=HYPERLINK("x","y")'])('leaves %s marked as text and comes back as it was', (value) => {
        const out = csvField(value);
        expect(out.replace(/^"/, '').startsWith("'")).toBe(true);
        expect(parseCsvLine(out)).toEqual([value]);
        expect(readCsv(`name\n${out}`).rows[1].cells).toEqual([value]);
    });

    it.each(['-', '=', '-3', '+2.5', 'O-QB-0', 'Smith', "'Neil"])('leaves %s as it is', (value) => {
        expect(csvField(value)).toBe(value);
        expect(parseCsvLine(value)).toEqual([value]);
    });
});
