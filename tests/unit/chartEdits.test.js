import { describe, it, expect } from 'vitest';
import {
    movePlayer, moveRow, setSpots, addRow, addRowsOf, tidy, placeSigning, placeCandidate, IR, CUT, signedNotice, cutNotice,
} from '../../src/utils/chartEdits';

const slot = (name, zone = '53', arrival) => ({ name, zone, ...(arrival ? { arrival } : {}) });
const chart = (depthChart = {}, more = {}) => ({
    positionConfig: { offense: [{ id: 'qb', label: 'QB', slots53: 2 }], defense: [{ id: 'cb', label: 'CB.L', slots53: 1 }] },
    depthChart, reserve: [], cuts: [], ...more,
});
const names = row => (row ?? []).map(s => (s ? `${s.name}/${s.zone}` : null));

describe('moving a player', () => {
    it('swaps with whoever stands there, keeping how each arrived', () => {
        const next = movePlayer(chart({ qb: [slot('Al', '53', 'FA'), slot('Bo', '53', '24/1')] }),
            { posId: 'qb', slotIdx: 0, slot: slot('Al', '53', 'FA') }, { posId: 'qb', slotIdx: 1, targetZone: '53' });
        expect(next.depthChart.qb.map(s => [s.name, s.arrival])).toEqual([['Bo', '24/1'], ['Al', 'FA']]);
    });

    it('to the cuts and back keeps the arrival; off injured reserve loses only "IR"', () => {
        const cut = movePlayer(chart({ qb: [slot('Al', '53', 'UDFA')] }),
            { posId: 'qb', slotIdx: 0, slot: slot('Al', '53', 'UDFA') }, { posId: CUT });
        expect([names(cut.depthChart.qb), cut.cuts.map(s => s.arrival)]).toEqual([[null], ['UDFA']]);
        const back = movePlayer(cut, { posId: CUT, slotIdx: 0, slot: cut.cuts[0] }, { posId: 'qb', slotIdx: 0, targetZone: '53' });
        expect(back.depthChart.qb[0].arrival).toBe('UDFA');

        const hurt = chart({}, { reserve: [slot('Cy', 'ir', 'IR')] });
        const active = movePlayer(hurt, { posId: IR, slotIdx: 0, slot: hurt.reserve[0] }, { posId: 'qb', slotIdx: 0, targetZone: '53' });
        expect(active.depthChart.qb[0].arrival ?? null).toBeNull();
        expect(active.reserve).toEqual([]);
    });

    it('nowhere else than it was changes nothing', () => {
        const state = chart({ qb: [slot('Al')] });
        expect(movePlayer(state, { posId: 'qb', slotIdx: 0 }, { posId: 'qb', slotIdx: 0 })).toBe(state);
    });
});

describe('rows', () => {
    it('move within and between the two sides', () => {
        const moved = moveRow(chart(), 0, 'offense', 0, 'defense');
        expect([moved.positionConfig.offense, moved.positionConfig.defense.map(r => r.id)]).toEqual([[], ['qb', 'cb']]);
    });

    it('take a new number of spots, a new row, and the rows another chart has', () => {
        expect(setSpots(chart(), 'cb', 3).positionConfig.defense[0].slots53).toBe(3);
        expect(addRow(chart(), 'offense', 'WR.Z').positionConfig.offense[1]).toMatchObject({ label: 'WR.Z', slots53: 2 });
        const other = chart();
        other.positionConfig.offense.push({ id: 'x', label: 'TE', slots53: 3 });
        const both = addRowsOf(chart(), other);
        expect(both.positionConfig.offense.map(r => r.id)).toEqual(['qb', 'O-TE-0']);
        expect(both.depthChart['O-TE-0']).toEqual([]);
    });

    it('are tidied: 53 by place, three squad places, then the reserve without gaps', () => {
        const state = tidy(chart({ cb: [null, null, slot('Ps', 'ps'), null, null, slot('R1', 'r'), null, slot('R2', 'r')] }));
        expect(names(state.depthChart.cb)).toEqual([null, 'Ps/ps', null, null, 'R1/r', 'R2/r']);
    });
});

describe('fewer spots', () => {
    it('hide nobody: whoever no longer fits the 53 stays in the row', () => {
        const fewer = setSpots(chart({ cb: [slot('Aldo'), slot('Brice')] }, {
            positionConfig: { offense: [], defense: [{ id: 'cb', label: 'CB.L', slots53: 2 }] },
        }), 'cb', 1);
        expect(tidy(fewer).depthChart.cb.filter(Boolean).map(s => s.name)).toEqual(['Aldo', 'Brice']);
    });
});

describe('placing', () => {
    const al = { name: 'Al', position: 'CB', rosterRow: 'CB.L', playerId: 'p' };

    it('a signing fills the 53, then the squad, then the reserve', () => {
        let state = chart();
        const at = [];
        for (let i = 0; i < 5; i += 1) {
            const placed = placeSigning(state, { ...al, name: `P${i}` });
            state = placed.state;
            at.push(placed.at);
        }
        expect(at).toEqual(['53', 'ps', 'ps', 'ps', 'r']);
    });

    it('a candidate takes a free 53 spot, else the reserve', () => {
        const first = placeCandidate(chart(), al);
        const second = placeCandidate(first.state, { ...al, name: 'Bo' });
        expect([first.at, second.at]).toEqual(['53', 'r']);
    });

    it.each([['a signing', placeSigning], ['a candidate', placeCandidate]])('%s with no row takes a free kicker spot, else is cut', (_, place) => {
        const kicker = { name: 'K1', position: 'PK', playerId: 'k' };
        const first = place(chart(), kicker);
        const second = place(first.state, { ...kicker, name: 'K2' });
        expect([first.at, first.spot, second.at, second.holder.name]).toEqual(['spot', 'K', 'cuts', 'K1']);
        expect(second.state.cuts.map(s => s.name)).toEqual(['K2']);
        expect(place(chart(), { name: 'Zed', position: 'ZZ' }).at).toBe('cuts');
    });
});

describe('what is said about a signing', () => {
    const rows = { offense: [{ id: 'lt', label: 'LT', slots53: 1 }], defense: [] };
    const said = (placed, position = 'OT') => signedNotice(placed, 'Test Tackle', position, rows).message;

    it('names the row and where in it he landed', () => {
        expect(said({ at: '53', rowId: 'lt' })).toBe('Signed Test Tackle — LT, 53-man.');
        expect(said({ at: 'ps', rowId: 'lt' })).toBe('Signed Test Tackle — LT, practice squad.');
        expect(said({ at: 'spot', spot: 'Kicker' })).toBe('Signed Test Tackle — Kicker.');
    });

    it('says why somebody is in the cut panel: no row takes him, or the spot is held', () => {
        expect(said({ at: 'cuts' }, 'GUNNER')).toBe('Test Tackle is in the cut panel: no depth-chart row takes GUNNER.');
        expect(said({ at: 'cuts', spot: 'Kicker', holder: { name: 'Harrison Butker' } }, 'K'))
            .toBe('Test Tackle is in the cut panel: Harrison Butker has the Kicker spot.');
        expect(cutNotice({ at: '53' }, 'A', 'QB')).toBeNull();
    });
});
