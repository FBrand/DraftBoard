import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { repository } from '../../src/data/repository';
import { bindSharedSettings } from '../../src/data/settingsBinding';
import { getGlobalTeam, getSessionTeam, setGlobalTeam, setSessionTeam, signingClub } from '../../src/utils/appSettings';
import { takeUpTeam } from '../../src/utils/team';
import { recordSigning } from '../../src/utils/rosterImport';
import { openRegistry } from '../../src/utils/playerRegistry';
import { playerFields } from '../../src/data/fieldNames';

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
        expect(record().t ?? null).toBeNull();
    });

    it('is not fixed into an expert\x27s record before there is a show\x27s team', async () => {
        expert();
        await takeUpTeam();
        expect(record()).toEqual({ n: 'Me' });

        setGlobalTeam('BUF');
        expect(getSessionTeam()).toBe('BUF');
        await takeUpTeam();
        expect(record().t).toBe('BUF');
    });
});

describe('signing on an expert\x27s own roster', () => {
    const him = () => playerFields.fat(repository.get('players', 'p_1'));
    beforeEach(async () => {
        await openRegistry();
        await repository.set('players', 'p_1', playerFields.lean({ name: 'Theirs Now', position: 'QB', team: 'KC' }));
        setGlobalTeam('BUF');
        expert();
        await takeUpTeam();
    });

    it('records the move where their team is the show\x27s', () => {
        recordSigning('p_1', { team: 'BUF', previousTeam: 'KC', draftYear: 2024 });
        expect(him()).toMatchObject({ team: 'BUF', previousTeam: 'KC', draftYear: 2024 });
    });

    it('says nothing about his club, past or present, where it is not', () => {
        setSessionTeam('LV');
        recordSigning('p_1', { team: 'LV', previousTeam: 'KC', draftYear: 2024 });

        expect(him()).toMatchObject({ team: 'KC', draftYear: 2024 });
        expect(him().previousTeam ?? null).toBeNull();
    });
});
