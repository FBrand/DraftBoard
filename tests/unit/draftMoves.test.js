import { describe, it, expect } from 'vitest';
import {
    NEW_DRAFT, isTaken, makePick, swapPick, sign, undoLatest, resetPicks, resetSignings, importPicks, keepPick,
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

    it('that is not ours goes to nobody', () => {
        const first = makePick(NEW_DRAFT, al, 'p_al', 'KC').state;
        const second = makePick(first, bo, 'p_bo', 'KC').state;
        expect(seen(second)).toEqual([['p_al', 1, '-', false], ['p_bo', 2, '-', false]]);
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

    it('goes with a reset, which returns every pick we used and keeps the signings', () => {
        const made = sign(makePick(at({ ourPicksLeft: [1, 40] }), al, 'p_al', 'KC').state, [{ ...bo, playerId: 'p_bo' }], 'KC').state;
        expect(resetPicks(made)).toMatchObject({ ourPicksLeft: [1, 40], currentPick: 1 });
        expect(resetPicks(made).drafted.map(p => p.playerId)).toEqual(['p_bo']);
        expect(resetSignings(made).drafted.map(p => p.playerId)).toEqual(['p_al']);
        expect(resetSignings(made).currentPick).toBe(2);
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

describe('one number held twice', () => {
    it('is settled by keeping one: the other leaves the draft, nothing else moves', () => {
        const twice = at({ currentPick: 3, drafted: [
            { playerId: 'p_al', pickNumber: 1, team: 'KC' }, { playerId: 'p_bo', pickNumber: 1, team: 'LV' },
            { playerId: 'p_cy', pickNumber: 2, team: 'NYJ' }] });
        const kept = keepPick(twice, 1, 'p_bo');
        expect(kept.drafted.map(p => p.playerId)).toEqual(['p_bo', 'p_cy']);
        expect(kept.currentPick).toBe(3);
        expect(keepPick(twice, 2, 'p_cy')).toBe(twice);
        expect(keepPick(twice, 1, 'p_nobody')).toBe(twice);
        // Both lines one player, as a swap on a doubled number left them: one stays.
        const same = at({ drafted: [{ playerId: 'p_al', pickNumber: 1 }, { playerId: 'p_al', pickNumber: 1 }] });
        expect(keepPick(same, 1, 'p_al').drafted).toHaveLength(1);
    });
});
