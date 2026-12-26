import { describe, it, expect } from 'vitest';
import {
    NEW_DRAFT, isTaken, makePick, swapPick, sign, undoLatest, reset, importPicks, applyFeed,
} from '../../src/utils/draftMoves';

const al = { id: 'p_al', name: 'Al Ray', position: 'QB', school: 'X' };
const bo = { id: 'p_bo', name: 'Bo Day', position: 'CB', school: 'Y' };
const at = more => ({ ...NEW_DRAFT, ...more });
/** What identifies a pick, without the player's other details. */
const seen = state => state.drafted.map(p => [p.playerId ?? p.name, p.pickNumber, p.team, p.draftedByUs]);

describe('a pick', () => {
    it('takes the number on the clock and moves on; ours uses one of our picks', () => {
        const { state } = makePick(at({ currentPick: 9, ourPicksLeft: [9, 40] }), al, 'p_al', 'KC');
        expect(seen(state)).toEqual([['p_al', 9, 'KC', true]]);
        expect(state.ourPicksLeft).toEqual([40]);
        expect(state.currentPick).toBe(10);
        expect(isTaken(state.drafted, 'p_al')).toBe(true);
    });

    it('that is not ours goes to the club the draft order names, else to nobody', () => {
        const order = [{ overall: '1', team: 'LV' }];
        const first = makePick(at({ remotePicks: order }), al, 'p_al', 'KC').state;
        const second = makePick(first, bo, 'p_bo', 'KC').state;
        expect(seen(second)).toEqual([['p_al', 1, 'LV', false], ['p_bo', 2, '-', false]]);
    });

    it('can be swapped for another player, keeping number, club and whose it was', () => {
        const made = makePick(at({ ourPicksLeft: [1] }), al, 'p_al', 'KC').state;
        expect(seen(swapPick(made, 1, bo, 'p_bo'))).toEqual([['p_bo', 1, 'KC', true]]);
        expect(swapPick(made, 7, bo, 'p_bo')).toBe(made);
    });

    it('is undone latest first, and ours returns to our picks left', () => {
        const one = makePick(at({ ourPicksLeft: [1, 40] }), al, 'p_al', 'KC').state;
        const two = makePick(one, bo, 'p_bo', 'KC').state;
        const back = undoLatest(undoLatest(two));
        expect(back).toMatchObject({ drafted: [], ourPicksLeft: [1, 40], currentPick: 1 });
        expect(undoLatest(back)).toBe(back);
    });

    it('goes with a reset, which returns every pick we used', () => {
        const made = makePick(at({ ourPicksLeft: [1, 40] }), al, 'p_al', 'KC').state;
        expect(reset(made)).toMatchObject({ drafted: [], ourPicksLeft: [1, 40], currentPick: 1 });
    });
});

describe('signings', () => {
    it('are numbered past the draft, keep an empty club, and leave the clock alone', () => {
        const { state, signed } = sign(at({ currentPick: 12 }), [
            { ...al, playerId: 'p_al' }, { ...bo, playerId: 'p_bo', team: '' },
        ], 'KC');
        expect(signed.map(s => [s.team, s.draftedByUs])).toEqual([['KC', true], [null, false]]);
        expect(signed[1].pickNumber).toBe(signed[0].pickNumber + 1);
        expect(signed[0].pickNumber).toBeGreaterThan(200);
        expect(state.currentPick).toBe(12);
        const more = sign(state, [{ id: 'p_cy', playerId: 'p_cy', name: 'Cy' }], 'KC');
        expect(more.signed[0].pickNumber).toBe(signed[1].pickNumber + 1);
    });
});

describe('a file of picks', () => {
    it('replaces the picks and puts the clock after the highest', () => {
        const before = makePick(NEW_DRAFT, bo, 'p_bo', 'KC').state;
        const state = importPicks(before, {
            ourPicksLeft: [30],
            draftedPlayers: [{ playerId: 'p_al', name: 'Al', pickNumber: 5, team: 'KC' }, { playerId: 'p_zz', name: 'Zed', pickNumber: 7, team: 'LV' }],
        }, [al], 'KC');
        expect(seen(state)).toEqual([['p_al', 5, 'KC', true], ['p_zz', 7, 'LV', false]]);
        expect(state.drafted[0]).toMatchObject({ school: 'X', name: 'Al Ray' });
        expect(state).toMatchObject({ ourPicksLeft: [30], currentPick: 8 });
    });
});

describe('a live feed', () => {
    const feed = [
        { overall: 1, team: 'LV', player: { name: 'Al Ray' } },
        { overall: 2, team: 'KC', player: { name: 'Nobody Known' } },
        { overall: 9, team: 'KC', player: null },
    ];
    const apply = (state, more) => applyFeed(state, feed, {
        board: [al, bo], held: new Set(), before: null, team: 'KC', ...more,
    });

    it('fills picks, stands in for a player the board lacks, and takes our numbers', () => {
        const { state, fed } = apply(at({ ourPicksLeft: [3] }));
        expect(seen(state)).toEqual([['Al Ray', 1, 'LV', false], ['Nobody Known', 2, 'KC', true]]);
        expect(state).toMatchObject({ currentPick: 3, ourPicksLeft: [9], remotePicks: feed });
        expect(fed).toEqual([9]);
    });

    it('does not fill a number twice, nor undo an edit of our picks', () => {
        const first = apply(NEW_DRAFT);
        const edited = { ...first.state, ourPicksLeft: [9, 50] };
        const again = apply(edited, { held: first.held, before: first.fed });
        expect(again.state.drafted).toBe(edited.drafted);
        expect(again.state.ourPicksLeft).toEqual([9, 50]);
        const removed = apply({ ...first.state, ourPicksLeft: [] }, { held: first.held, before: first.fed });
        expect(removed.state.ourPicksLeft).toEqual([]);
    });
});
