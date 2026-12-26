import { describe, it, expect, beforeEach } from 'vitest';
import { seedApp } from './seedForTests';
import { repository } from '../../src/data/repository';
import { listSeasons, setViewedSeason } from '../../src/utils/seasons';
import { startSeason } from '../../src/utils/seasonChange';
import { draftYear, getRoundSizes, setRoundSizes, getPositionValue, setPositionValue } from '../../src/utils/appSettings';
import { bindSharedSettings } from '../../src/data/settingsBinding';

beforeEach(async () => {
    globalThis.resetStorage();
    repository.invalidate();
    await seedApp();
});

const seasonOf = year => listSeasons().find(s => s.year === year).id;

describe('the season being worked in', () => {
    it('gives the year, not a constant', async () => {
        await startSeason(2027);
        setViewedSeason(seasonOf(2027));
        expect(draftYear()).toBe(2027);
        setViewedSeason(seasonOf(2026));
        expect(draftYear()).toBe(2026);
    });

    it('holds its own round sizes', async () => {
        const before = getRoundSizes();
        await startSeason(2027);
        setViewedSeason(seasonOf(2027));
        setRoundSizes('33, 34, 35');
        expect(getRoundSizes()).toEqual([33, 34, 35]);
        setViewedSeason(seasonOf(2026));
        expect(getRoundSizes()).toEqual(before);
    });
});

describe('a setting that is the same for everybody', () => {
    it('is kept in the store, where another browser reads it', async () => {
        await bindSharedSettings();
        setPositionValue('K, P, QB');
        expect(repository.get('settings', 'app').position_value_v1).toBe('["K","P","QB"]');
        localStorage.removeItem('position_value_v1');
        expect(getPositionValue()).toEqual(['K', 'P', 'QB']);
    });
});
