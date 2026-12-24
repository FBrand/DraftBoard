import { describe, it, expect, beforeEach } from 'vitest';
import { match, twinOf, MAX_SCORE } from '../../src/utils/matchPlayer';
import { repository } from '../../src/data/repository';
import { playerFields } from '../../src/data/fieldNames';
import { PLAYERS, createPlayer, byId } from '../../src/utils/playerRegistry';

const put = ({ id, ...p }) => repository.set(PLAYERS, id, playerFields.lean({ aliases: [], hidden: false, ...p }));
const pct = score => Math.round((score / MAX_SCORE) * 100);

const moore = { id: 'p_moore', name: 'DJ Moore', position: 'WR', school: 'Maryland', draftYear: 2018, team: 'BUF', previousTeam: 'CHI' };
const row = { name: 'DJ Moore', position: 'WR', school: 'Maryland', draftYear: 2018 };

/** The score of the only candidate, as a percentage, or null without one. */
const only = (incoming, options) => match(incoming, options).matches[0]?.percent ?? null;

beforeEach(async () => {
    globalThis.resetStorage();
    repository.invalidate();
    await repository.ready(PLAYERS);
    put(moore);
});

describe('the matcher', () => {
    it('finds the perfect match, and only with all four fields set', () => {
        expect(match(row).exactMatch.id).toBe('p_moore');
        expect(only(row)).toBe(pct(160));
        for (const field of ['position', 'school', 'draftYear']) {
            expect(match({ ...row, [field]: '' }).exactMatch, field).toBeNull();
        }
    });

    it.each([
        ['D.J. Moore', 95],
        ['dj moore', 95],
        ['DJ Moore Jr', 85],
        ['Moore', 70],
        ['DJ Moor', 60],
        ['DJ Moar', 50],
    ])('scores the name %s as %i', (name, score) => {
        expect(only({ ...row, name })).toBe(pct(score + 60));
        expect(match({ ...row, name }).exactMatch).toBeNull();
    });

    it('gives nothing for a different name, so school and position alone are not enough', () => {
        expect(match({ ...row, name: 'Stefon Diggs' }).matches).toEqual([]);
    });

    it('never offers a different name, even with school, position and team agreeing', () => {
        expect(match({ ...row, name: 'Stefon Diggs', team: 'BUF', previousTeam: 'CHI' }).matches).toEqual([]);
    });

    it('allows one typo per three letters', () => {
        put({ id: 'p_bo', name: 'Bo Nix', position: 'QB', school: 'Oregon' });
        expect(match({ name: 'Bo Nyxx', position: 'QB', school: 'Oregon' }).matches).toEqual([]);
    });

    it('keeps Ohio and Ohio State apart', () => {
        expect(only({ ...row, school: 'Maryland State' })).toBe(pct(120));
    });

    it('scores an unset school or position as half, a compatible position too', () => {
        expect(only({ ...row, school: '' })).toBe(pct(140));
        expect(only({ ...row, position: '' })).toBe(pct(150));
        put({ id: 'p_t', name: 'Will Tackle', position: 'OT', school: 'Iowa', draftYear: 2020 });
        expect(only({ name: 'Will Tackle', position: 'IOL', school: 'Iowa', draftYear: 2020 })).toBe(pct(150));
    });

    it('weighs the draft year', () => {
        expect(only({ ...row, draftYear: null })).toBe(pct(160 * 0.95));
        expect(only({ ...row, draftYear: 2019 })).toBe(pct(160 * 0.75));
        expect(only({ ...row, draftYear: 2020 })).toBeNull();
    });

    it('counts team and previous team', () => {
        expect(only({ ...row, team: 'BUF', previousTeam: 'CHI' })).toBe(pct(175));
    });

    it('compares where a signing comes from with where the record has him', () => {
        expect(only({ ...row, team: 'KC', from: 'BUF' })).toBe(pct(170));
        expect(only({ ...row, team: 'KC', from: 'CHI' })).toBe(pct(165));
    });

    it('takes a known id over a differing name, and ignores an unknown one', () => {
        expect(match({ id: 'p_moore', name: 'Somebody Else' }).exactMatch.name).toBe('DJ Moore');
        expect(match({ ...row, id: 'p_nobody' }).exactMatch.id).toBe('p_moore');
    });

    it('counts an earlier name', () => {
        put({ ...moore, name: 'Denniston Moore', aliases: [{ name: 'DJ Moore' }] });
        expect(match(row).exactMatch.id).toBe('p_moore');
    });

    it('has no single perfect match between two identical records', () => {
        put({ ...moore, id: 'p_twin' });
        expect(match(row).exactMatch).toBeNull();
    });

    it('lists best first, equal scores alphabetically', () => {
        put({ ...moore, id: 'p_b', name: 'DJ Moors' });
        put({ ...moore, id: 'p_a', name: 'DJ Moora' });
        expect(match(row).matches.map(m => m.player.id)).toEqual(['p_moore', 'p_a', 'p_b']);
    });

    it('can be limited to a season, and takes another cutoff', () => {
        put({ ...moore, usedIn: ['s2018'] });
        expect(only(row, { season: 's2018' })).toBe(pct(160));
        expect(only(row, { season: 's2030' })).toBeNull();
        expect(match(row, { cutoff: 160 })).toMatchObject({ exactMatch: { id: 'p_moore' }, matches: [] });
    });
});

describe('a new player', () => {
    it('keeps the draft year he is created with, and has none otherwise', () => {
        const prospect = createPlayer({ name: 'New Prospect', position: 'QB', school: 'Iowa', draftYear: 2027 });
        const veteran = createPlayer({ name: 'Old Hand', position: 'QB' });
        expect(byId(prospect).draftYear).toBe(2027);
        expect(byId(veteran).draftYear ?? null).toBeNull();
    });
});

describe('renaming somebody into another player', () => {
    beforeEach(() => put({ ...moore, id: 'p_other', name: 'Some Body' }));

    it('is caught when name, position, school and draft year would all be the same', () => {
        expect(twinOf('p_other', { name: 'DJ Moore', school: 'Maryland' })?.id).toBe('p_moore');
    });

    it('is allowed when one of them differs or a draft year is unset', () => {
        expect(twinOf('p_other', { name: 'DJ Moore', school: 'Iowa' })).toBeNull();
        expect(twinOf('p_other', { name: 'DJ Moore', school: 'Maryland', position: 'QB' })).toBeNull();
        put({ id: 'p_undated', name: 'No Year', position: 'WR', school: 'Maryland' });
        expect(twinOf('p_undated', { name: 'DJ Moore', school: 'Maryland' })).toBeNull();
    });

    it('never counts the player himself', () => {
        expect(twinOf('p_moore', { name: 'DJ Moore', school: 'Maryland' })).toBeNull();
    });
});
