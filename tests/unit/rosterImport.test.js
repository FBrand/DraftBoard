import { describe, it, expect, beforeEach } from 'vitest';
import { applyRosterRows, reviewRosterRows, rosterNote, rowsFromChart } from '../../src/utils/rosterImport';
import { choose, NEW, statusOf } from '../../src/utils/reviewRow';
import { formatRosterList, parseRosterList } from '../../src/utils/rosterList';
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
        const state = applyRosterRows(reviewRosterRows(rows(), 'KC'), layout);
        const [known, made] = state.depthChart['O-QB-0'];
        expect(known).toMatchObject({ name: 'Known Man', playerId: 'p_known', arrival: '24/1', zone: '53' });
        expect(byId(made.playerId)).toMatchObject({ name: 'New Man', previousTeam: 'DEN' });
        expect(byId(made.playerId).team ?? null).toBeNull();
        expect(loadRegistry()).toHaveLength(2);
    });

    it('takes the draft year from the arrival where the file gives none', () => {
        const state = applyRosterRows(reviewRosterRows(parseRosterList('name,spot,arrival\nRookie,QB,UDFA'), 'KC'), layout);
        expect(byId(state.depthChart['O-QB-0'][0].playerId)).toMatchObject({ isUdfa: true, draftYear: expect.any(Number) });
    });

    it('stores a position and school the record leaves blank, and overwrites neither', () => {
        repository.set(PLAYERS, 'p_blank', playerFields.lean({ name: 'Blank Man', position: '', aliases: [], hidden: false }));
        const file = 'id,name,position,school,spot\np_blank,Blank Man,IOL,Tennessee,QB\np_known,Known Man,WR,Iowa,QB';
        applyRosterRows(reviewRosterRows(parseRosterList(file), 'KC'), layout);

        expect(byId('p_blank')).toMatchObject({ position: 'IOL', school: 'Tennessee' });
        expect(byId('p_known').position).toBe('QB');
    });

    it('brings a chart back the way it went out: rows, spot counts, who stands where', () => {
        const two = { offense: [{ id: 'O-QB-0', label: 'QB', slots53: 2 }], defense: [{ id: 'D-CB-0', label: 'CB.L', slots53: 3 }] };
        const out = applyRosterRows(reviewRosterRows(rows(), null), two);
        const file = formatRosterList(out);
        const back = applyRosterRows(reviewRosterRows(parseRosterList(file), null), two);
        const seen = state => [state.positionConfig, Object.fromEntries(Object.entries(state.depthChart)
            .map(([row, slots]) => [row, slots.map(s => (s ? [s.name, s.zone, s.playerId] : null))]))];
        expect(seen(back)).toEqual(seen(out));
        expect(back.depthChart['O-QB-0'].filter(Boolean)).toHaveLength(2);
    });

    it('changes no club, and does not say he came from the one he is at', () => {
        repository.set(PLAYERS, 'p_known', playerFields.lean({ name: 'Known Man', position: 'QB', team: 'LV', aliases: [], hidden: false }));
        applyRosterRows(reviewRosterRows(parseRosterList('id,name,spot\np_known,Known Man,QB'), 'KC'), layout);

        expect(byId('p_known')).toMatchObject({ team: 'LV' });
        expect(byId('p_known').previousTeam ?? null).toBeNull();
    });

    it('counts a second specialist among those going to Cuts', () => {
        const reviewed = reviewRosterRows(parseRosterList('name,spot\nFirst Kicker,K\nSecond Kicker,K'), 'KC');
        expect(rosterNote(reviewed, layout)).toContain('1 with no spot');
    });

    it('reads a parsed depth chart as rows, taking the arrival out of the name', () => {
        const rows = rowsFromChart({
            positionConfig: layout, reserve: ['Hurt Man'],
            depthChart: { 'O-QB-0': [{ name: 'Known Man:24/1', zone: '53' }, undefined, { name: 'Squad Man', zone: 'ps' }], P: [{ name: 'Punt Man:UDFA', zone: '53' }] },
        });
        expect(rows.map(r => [r.name, r.spot, r.zone, r.arrival])).toEqual([
            ['Known Man', 'QB', '53', '24/1'], ['Squad Man', 'QB', 'ps', ''], ['Punt Man', 'P', '53', 'UDFA'], ['Hurt Man', '', 'ir', ''],
        ]);
    });

    it('gives a new player no club', () => {
        const reviewed = reviewRosterRows(rows(), 'KC');
        const state = applyRosterRows(reviewed.map(r => ({ ...r, review: choose(r.review, NEW) })), layout);
        expect(byId(state.depthChart['O-QB-0'][1].playerId).team ?? null).toBeNull();
    });
});
