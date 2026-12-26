import { describe, it, expect } from 'vitest';
import { parseRankings } from '../../src/utils/dataParser';
import { parseRosterList } from '../../src/utils/rosterList';
import { parseUdfaList } from '../../src/utils/udfaList';
import { deserializeDraftState } from '../../src/utils/sessionSerializer';
import { parseProspectCSV } from '../../src/utils/prospects';
import { readCsvFile } from '../../src/utils/csvFile';

describe('a chosen file', () => {
    const file = bytes => new Blob([new Uint8Array(bytes)]);

    it('is read as UTF-8, or else as what Excel saves as ANSI', async () => {
        expect(await readCsvFile(file([0x4a, 0x6f, 0x73, 0xc3, 0xa9]))).toBe('José');
        expect(await readCsvFile(file([0x4a, 0x6f, 0x73, 0xe9]))).toBe('José');
    });
});

/** What a German Excel writes as "CSV", with a nickname in quotes. */
describe('every import reads a semicolon file', () => {
    const name = 'Ed "Ace" Lee';
    const cell = '"Ed ""Ace"" Lee"';

    it('a board', () => {
        expect(parseRankings(`id;name;position;school;round;tier\n;${cell};QB;X;1;2\n`)[0])
            .toMatchObject({ name, position: 'QB', round: 1, tier: 2 });
    });

    it('a roster', () => {
        expect(parseRosterList(`name;position;spot;zone\n${cell};QB;QB;53\n`)[0]).toMatchObject({ name, spot: 'QB' });
    });

    it('signed free agents', () => {
        expect(parseUdfaList(`name;position;school;team\n${cell};QB;X;KC\n`)[0]).toMatchObject({ name, team: 'KC' });
    });

    it('picks', () => {
        const out = deserializeDraftState(`# OurPicksLeft: 9\nname;position;school;overall;team\n${cell};QB;X;3;KC\n`);
        expect(out.ourPicksLeft).toEqual([9]);
        expect(out.draftedPlayers[0]).toMatchObject({ name, pickNumber: 3 });
    });

    it('new prospects', () => {
        expect(parseProspectCSV(`name;position;school\n${cell};QB;X\n`)[0]).toMatchObject({ name, position: 'QB' });
    });
});
