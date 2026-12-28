import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { repository } from '../../src/data/repository';
import { bindSharedSettings } from '../../src/data/settingsBinding';
import { getGlobalTeam, getSessionTeam, setGlobalTeam, setSessionTeam, signingClub } from '../../src/utils/appSettings';
import { takeUpTeam } from '../../src/utils/team';

/** The show's team, and an expert's own, which starts as the show's and is then theirs. */
const KEY = 'session_team_v1';
const me = 'a_1';
const expert = () => {
    vi.spyOn(repository, 'isExpert').mockReturnValue(true);
    vi.spyOn(repository, 'identity').mockReturnValue(me);
};
const record = () => repository.get('authors', me);

beforeEach(async () => {
    globalThis.resetStorage();
    repository.invalidate();
    await bindSharedSettings();
    await repository.ready('authors');
    await repository.set('authors', me, { n: 'Me' });
});
afterEach(() => vi.restoreAllMocks());

describe('the team', () => {
    it('is the show\x27s for a visitor who chose none, and theirs in the browser once chosen', () => {
        setGlobalTeam('buf');
        expect(getSessionTeam()).toBe('BUF');

        setSessionTeam('lv');
        expect(getSessionTeam()).toBe('LV');
        expect(getGlobalTeam()).toBe('BUF');
        expect(record()).toEqual({ n: 'Me' });
        // A visitor's writes are their own.
        expect(signingClub()).toBe('LV');
    });

    it('is copied to an expert from the show\x27s once, and independent after', async () => {
        setGlobalTeam('BUF');
        expert();
        await takeUpTeam();
        expect(record()).toEqual({ n: 'Me', t: 'BUF' });

        setGlobalTeam('NYJ');
        await takeUpTeam();
        expect(getSessionTeam()).toBe('BUF');
        setSessionTeam('lv');
        expect(record().t).toBe('LV');
        expect(getGlobalTeam()).toBe('NYJ');
    });

    it('takes up the one an expert\x27s browser has, and leaves it there', async () => {
        localStorage.setItem(KEY, 'SEA');
        setGlobalTeam('BUF');
        expert();
        await takeUpTeam();

        expect(record().t).toBe('SEA');
        expect(localStorage.getItem(KEY)).toBe('SEA');
    });

    it('goes onto a shared player from an expert\x27s own chart only where it is the show\x27s', async () => {
        setGlobalTeam('BUF');
        expert();
        await takeUpTeam();
        expect(signingClub()).toBe('BUF');

        setSessionTeam('LV');
        expect(signingClub()).toBeNull();
    });

    it('goes back to the show\x27s when an expert empties theirs', async () => {
        setGlobalTeam('BUF');
        expert();
        setSessionTeam('LV');
        setSessionTeam('');

        expect(getSessionTeam()).toBe('BUF');
    });
});
