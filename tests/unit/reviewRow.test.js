import { describe, it, expect, beforeEach } from 'vitest';
import { createRow, choose, edit, repeats, sharedPicks, statusOf, submittedPlayer, unresolved, NEW } from '../../src/utils/reviewRow';
import { repository } from '../../src/data/repository';
import { playerFields } from '../../src/data/fieldNames';
import { PLAYERS } from '../../src/utils/playerRegistry';

const put = ({ id, ...p }) => repository.set(PLAYERS, id, playerFields.lean({ aliases: [], hidden: false, ...p }));
const love = { id: 'p_love', name: 'Jeremiyah Love', position: 'RB', school: 'Notre Dame', draftYear: 2026 };

beforeEach(async () => {
    globalThis.resetStorage();
    repository.invalidate();
    await repository.ready(PLAYERS);
    put(love);
});

const prospect = entered => createRow('scouting', entered, { draftYear: 2026 });

describe('a row under review', () => {
    it('preselects a perfect match, which cannot be unselected', () => {
        const row = prospect({ name: 'Jeremiyah Love', position: 'RB', school: 'Notre Dame' });
        expect(statusOf(row)).toBe('perfect');
        expect(choose(row, NEW).choice).toBe('p_love');
    });

    it('owes a choice while there are candidates, and is new without any', () => {
        expect(statusOf(prospect({ name: 'Jeremiah Love', position: 'RB' }))).toBe('open');
        expect(statusOf(prospect({ name: 'Somebody Else', position: 'RB' }))).toBe('new');
    });

    it('fills from a selected player and restores what was entered', () => {
        const row = choose(prospect({ name: 'Jeremiah Love' }), 'p_love');
        expect(row.fields).toMatchObject({ name: 'Jeremiyah Love', position: 'RB', school: 'Notre Dame' });
        expect(choose(row, NEW).fields).toMatchObject({ name: 'Jeremiah Love' });
        expect(choose(row, NEW).fields.school).toBeUndefined();
    });

    it('becomes a new player when name, position or school is changed', () => {
        const picked = choose(prospect({ name: 'Jeremiah Love' }), 'p_love');
        const changed = edit(picked, 'school', 'Iowa');
        expect(statusOf(changed)).toBe('new');
        expect(changed.fields).toEqual({ name: 'Jeremiah Love', school: 'Iowa', draftYear: 2026 });
    });

    it('releases a perfect match only by such a change', () => {
        const row = prospect({ name: 'Jeremiyah Love', position: 'RB', school: 'Notre Dame' });
        const changed = edit(row, 'position', 'WR');
        expect(statusOf(changed)).toBe('new');
        expect(statusOf(edit(changed, 'position', 'RB'))).toBe('perfect');
    });

    it('keeps the choice made while the name is still being typed out', () => {
        const typed = edit(prospect({ name: 'Jeremia' }), 'name', 'Jeremiah Love');
        expect(statusOf(typed)).toBe('open');
    });

    it('counts two draft years as two players in one import', () => {
        const row = year => createRow('roster', { name: 'Mike Smith', position: 'QB', draftYear: year }, { team: 'KC' });
        expect(repeats([row(2019), row(2024), row(2019)])).toEqual([-1, -1, 0]);
    });

    it('keeps a board reading of the position that his record does not share', () => {
        const picked = entered => choose(prospect({ name: 'Jeremiah Love', ...entered }), 'p_love');
        expect(picked({ position: 'WR' }).fields).toMatchObject({ position: 'RB', positionOverride: 'WR' });
        expect(picked({ position: 'RB' }).fields.positionOverride).toBeUndefined();
        expect(statusOf(edit(picked({}), 'positionOverride', 'FB'))).toBe('chosen');
        expect(choose(picked({ position: 'WR' }), NEW).fields.positionOverride).toBeUndefined();
    });

    it('takes no board reading from what was typed in a draft form', () => {
        const row = choose(createRow('draft', { name: 'Jeremiah Love', position: 'WR' }, { draftYear: 2026 }), 'p_love');
        expect(row.fields.position).toBe('RB');
        expect(row.fields.positionOverride).toBeUndefined();
    });

    it('never changes what the screen fixes', () => {
        const row = choose(createRow('draft', { name: 'Jeremiah Love' }, { draftYear: 2027, team: 'KC' }), 'p_love');
        expect(row.fields).toMatchObject({ draftYear: 2027, team: 'KC', name: 'Jeremiyah Love' });
    });

    it('takes a signing to come from the club the record has him at', () => {
        put({ ...love, team: 'DEN' });
        const row = choose(createRow('roster', { name: 'Jeremiah Love' }, { team: 'KC' }), 'p_love');
        expect(row.fields).toMatchObject({ team: 'KC', previousTeam: 'DEN', draftYear: 2026 });
    });

    it('keeps an id the source carried, under another name', () => {
        const row = createRow('scouting', { id: 'p_love', name: 'J. Love' }, { draftYear: 2026 });
        expect(statusOf(row)).toBe('perfect');
        expect(row.fields.name).toBe('Jeremiyah Love');
    });
});

describe('the draft form and a veteran', () => {
    it('does not offer somebody of an earlier class, so a namesake is a new player', () => {
        const veteran = { id: 'p_trey', name: 'Trey Smith', position: 'IOL', draftYear: 2021 };
        const row = createRow('draft', { name: 'Trey Smith' }, { draftYear: 2026 }, [veteran]);
        expect(row.matches).toEqual([]);
        expect(row.choice).toBe(NEW);
    });
});

describe('what a submitted player form says', () => {
    const form = (fields, preset = 'roster', more = {}) => ({ preset, fields, choice: 'new', ...more });
    const said = (fields, options, preset, more) => submittedPlayer(form(fields, preset, more), { team: 'KC', ...options });

    it('keeps a free agency candidate at his club, and keeps what he plays apart from where he stands', () => {
        const target = said({ name: 'Trey Smith', position: 'IOL', spot: 'RT', team: 'KC' }, { mode: 'candidate' });
        expect(target).not.toHaveProperty('team');
        expect(target).toMatchObject({ position: 'IOL', rosterRow: 'RT' });
        const signed = said({ name: 'Test Tackle', position: 'ot' }, { mode: 'roster', suffix: 'FA', rows: ['LT', 'RT'] });
        expect([signed.position, signed.rosterRow, signed.team, signed.arrival]).toEqual(['OT', undefined, 'KC', 'FA']);
    });

    it('does not say a target came from the club he is at', () => {
        const at = { pool: [{ id: 'p_1', team: 'LV' }], choice: 'p_1' };
        expect(said({ name: 'A', position: 'QB', previousTeam: 'LV' }, { mode: 'candidate', suffix: 'TR' }, 'roster', at)).not.toHaveProperty('previousTeam');
        expect(said({ name: 'A', position: 'QB', previousTeam: 'DEN' }, { mode: 'candidate', suffix: 'TR' }, 'roster', at).previousTeam).toBe('DEN');
    });

    it('takes the spot for the position, and the row his position names', () => {
        expect(said({ name: 'B', spot: 'K' }, { mode: 'roster' })).toMatchObject({ position: 'K', rosterRow: 'K' });
        expect(said({ name: 'C', position: 'qb' }, { mode: 'roster', rows: ['QB'] })).toMatchObject({ rosterRow: 'QB' });
    });

    it('says a signing with no club has none, in the UDFA stage', () => {
        expect(said({ name: 'D', position: 'WR', team: '' }, { mode: 'postdraft' }, 'udfa').team).toBe('');
    });
});

describe('one pick number for two lines of a picks file', () => {
    const rows = (...numbers) => numbers.map(pickNumber => ({ pickNumber }));

    it('is found on every line that holds it, as text or number', () => {
        expect(sharedPicks(rows(1, '1', 2))).toEqual([1, 1, null]);
        expect(sharedPicks(rows(7, 7, 7))).toEqual([7, 7, 7]);
    });

    it('is not found between signings, which hold no number of the draft', () => {
        expect(sharedPicks(rows('UDFA', 'UDFA', 'MCI', 'MCI', 9999, 9999))).toEqual([null, null, null, null, null, null]);
    });

    it('is gone once one of the two lines is left out, and holds the import back until then', () => {
        const file = rows(1, 1);
        const line = prospect({ name: 'Jeremiyah Love', position: 'RB', school: 'Notre Dame' });
        expect(unresolved(line, -1, sharedPicks(file)[0])).toBe(true);
        expect(unresolved(line, -1, sharedPicks(file.slice(1))[0])).toBe(false);
    });
});
