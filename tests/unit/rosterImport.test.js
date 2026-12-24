import { describe, it, expect, beforeEach } from 'vitest';
import { applyRosterRows, reviewRosterRows } from '../../src/utils/rosterImport';
import { choose, NEW, statusOf } from '../../src/utils/reviewRow';
import { parseRosterList } from '../../src/utils/rosterList';
import { repository } from '../../src/data/repository';
import { playerFields } from '../../src/data/fieldNames';
import { PLAYERS, byId, loadRegistry } from '../../src/utils/playerRegistry';

const layout = { offense: [{ id: 'O-QB-0', label: 'QB', slots53: 2 }], defense: [] };
const rows = () => parseRosterList('id,name,spot,arrival,previousTeam\np_known,Known Man,QB,24/1,\n,New Man,QB,FA,DEN');

beforeEach(async () => {
    globalThis.resetStorage();
    repository.invalidate();
    await repository.ready(PLAYERS);
    repository.set(PLAYERS, 'p_known', playerFields.lean({ name: 'Known Man', position: 'QB', aliases: [], hidden: false }));
});

describe('importing a roster list', () => {
    it('writes nothing while it is being reviewed', () => {
        const reviewed = reviewRosterRows(rows(), 'KC');
        expect(reviewed.map(r => statusOf(r.review))).toEqual(['perfect', 'new']);
        expect(loadRegistry()).toHaveLength(1);
    });

    it('creates the new ones on confirmation and places everybody', () => {
        const state = applyRosterRows(reviewRosterRows(rows(), 'KC'), layout, 'KC');
        const [known, made] = state.depthChart['O-QB-0'];
        expect(known).toMatchObject({ name: 'Known Man', playerId: 'p_known', arrival: '24/1', zone: '53' });
        expect(byId(made.playerId)).toMatchObject({ name: 'New Man', team: 'KC', previousTeam: 'DEN' });
        expect(loadRegistry()).toHaveLength(2);
    });

    it('takes the draft year from the arrival where the file gives none', () => {
        const state = applyRosterRows(reviewRosterRows(parseRosterList('name,spot,arrival\nRookie,QB,UDFA'), 'KC'), layout, 'KC');
        expect(byId(state.depthChart['O-QB-0'][0].playerId)).toMatchObject({ isUdfa: true, draftYear: expect.any(Number) });
    });

    it('does not give a candidate a club', () => {
        const reviewed = reviewRosterRows(rows(), 'KC');
        const state = applyRosterRows(reviewed.map(r => ({ ...r, review: choose(r.review, NEW) })), layout, null);
        expect(byId(state.depthChart['O-QB-0'][1].playerId).team ?? null).toBeNull();
    });
});
