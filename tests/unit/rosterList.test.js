import { describe, it, expect } from 'vitest';
import { formatRosterList, parseRosterList, placeRoster, ROSTER_COLUMNS } from '../../src/utils/rosterList';

const layout = {
    offense: [{ id: 'O-QB-0', label: 'QB', slots53: 2 }, { id: 'O-WR-0', label: 'WR', slots53: 1 }, { id: 'O-WR-1', label: 'WR', slots53: 1 }],
    defense: [{ id: 'D-EDGE-0', label: 'EDGE', slots53: 1 }],
};
const at = (name, spot, zone = '53', extra = {}) => ({ spot, slot: { name, zone, ...extra } });
const names = slots => Array.from(slots ?? [], s => s?.name ?? null);

describe('placing a list on the chart', () => {
    it('keeps the rows and their spot counts, in line order', () => {
        const state = placeRoster(layout, [at('One', 'QB'), at('Two', 'qb'), at('Squad', 'QB', 'ps')]);
        expect(state.positionConfig).toBe(layout);
        expect(names(state.depthChart['O-QB-0'])).toEqual(['One', 'Two', 'Squad']);
        expect(names(state.depthChart['O-WR-0'])).toEqual([]);
    });

    it('fills a second row of the same label, then the reserves of the first', () => {
        const state = placeRoster(layout, [at('A', 'WR'), at('B', 'WR'), at('C', 'WR')]);
        expect(names(state.depthChart['O-WR-0'])).toEqual(['A', null, null, null, 'C']);
        expect(state.depthChart['O-WR-0'][4].zone).toBe('r');
        expect(names(state.depthChart['O-WR-1'])).toEqual(['B']);
    });

    it('puts specialists, injured and cut players where they belong, and the unplaceable in cuts', () => {
        const state = placeRoster(layout, [at('Punter', 'P'), at('Hurt', '', 'ir'), at('Gone', '', 'cut'), at('Lost', 'XYZ')]);
        expect(names(state.depthChart.P)).toEqual(['Punter']);
        expect(names(state.reserve)).toEqual(['Hurt']);
        expect(names(state.cuts)).toEqual(['Gone', 'Lost']);
    });
});

describe('the file', () => {
    const records = { p_1: { name: 'Stored Name', position: 'QB', school: 'Iowa, Ames', draftYear: 2024, draftRound: 1 } };
    const state = placeRoster(layout, [
        at('Old Name', 'QB', '53', { playerId: 'p_1', arrival: '24/1' }),
        at('No Record', 'QB', 'ps'), at('Hurt', '', 'ir'), at('Gone', '', 'cut'),
    ]);
    const text = formatRosterList(state, id => records[id] ?? null);

    it('starts with id, name, position, school', () => {
        expect(text.split('\n')[0]).toBe(ROSTER_COLUMNS.join(','));
        expect(ROSTER_COLUMNS.slice(0, 4)).toEqual(['id', 'name', 'position', 'school']);
    });

    it('comes back as it went out', () => {
        const rows = parseRosterList(text);
        expect(rows[0]).toMatchObject({
            id: 'p_1', name: 'Stored Name', school: 'Iowa, Ames', spot: 'QB', zone: '53', arrival: '24/1', draftYear: '2024',
        });
        expect(rows.map(r => [r.name, r.spot, r.zone])).toEqual([
            ['Stored Name', 'QB', '53'], ['No Record', 'QB', 'ps'], ['Hurt', '', 'ir'], ['Gone', '', 'cut'],
        ]);
    });

    it('imports without ids, and a typed list without a header', () => {
        expect(parseRosterList('name,spot\nSomebody,QB')[0]).toMatchObject({ id: null, name: 'Somebody', spot: 'QB', zone: '53' });
        expect(parseRosterList('Somebody,QB,Iowa,QB,PS')[0]).toMatchObject({ name: 'Somebody', school: 'Iowa', zone: 'ps' });
    });
});
