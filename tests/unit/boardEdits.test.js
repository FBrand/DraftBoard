import { describe, it, expect } from 'vitest';
import { applyEntry, reorder, addPlayers, placeEntry } from '../../src/utils/boardEdits';
import { rankBoard } from '../../src/utils/boardRanking';
import { playerKey } from '../../src/utils/playerKey';

const player = (id, position = 'QB') => ({ id, name: id, position });
const entry = (id, round, tier, withinGroup) => ({ playerId: id, name: id, position: 'QB', round, tier, withinGroup });
const pool = [player('a'), player('b'), player('c')];
const entries = () => [entry('a', 1, 1, 1), entry('b', 1, 1, 2), entry('c', 1, 2, 1)];
const ranked = (list = entries(), players = pool) => {
    const map = new Map(list.map(e => [e.playerId, e]));
    return rankBoard(players, (name, p) => map.get(p?.id) ?? null);
};
const order = (list, players = pool) => ranked(list, players).map(p => `${p.id}:${p.round}.${p.tier}`);

describe('a card\'s changes', () => {
    it('to the tier put him at the end of it, also when only the tier is given', () => {
        const next = applyEntry(entries(), { playerId: 'a', tier: 2 }, ranked());
        expect(order(next)).toEqual(['b:1.1', 'c:1.2', 'a:1.2']);
    });

    it('to the rank move him there and into that tier', () => {
        const next = applyEntry(entries(), { playerId: 'c', personalRank: 1 }, ranked());
        expect(order(next)).toEqual(['c:1.1', 'a:1.1', 'b:1.1']);
        expect(next.every(e => !('personalRank' in e))).toBe(true);
    });

    it('to anything else leave the order alone', () => {
        const next = applyEntry(entries(), { playerId: 'a', position: 'WR' }, ranked());
        expect(order(next)).toEqual(order(entries()));
        expect(next[0].position).toBe('WR');
    });

    it('about somebody the board has no entry for make one', () => {
        const players = [...pool, player('d', 'CB')];
        const next = applyEntry(entries(), { playerId: 'd', tag: 'like' }, ranked(entries(), players));
        expect(next[3]).toMatchObject({ playerId: 'd', name: 'd', position: 'CB', tag: 'like' });
    });
});

describe('the ranking list', () => {
    it('moves one player, down as well as up', () => {
        const keys = ranked().map(playerKey);
        const down = reorder(entries(), ranked(), [keys[1], keys[0], keys[2]]);
        expect(order(down)).toEqual(['b:1.1', 'a:1.1', 'c:1.2']);
        const up = reorder(entries(), ranked(), [keys[2], keys[0], keys[1]]);
        expect(order(up)).toEqual(['c:1.1', 'a:1.1', 'b:1.1']);
        expect(reorder(entries(), ranked(), keys)).toBeNull();
    });
});

describe('added players', () => {
    const row = (id, more) => ({
        id, name: id, position: 'QB', school: '', tag: null, round: '', tier: '', rank: '', strengths: [], weaknesses: [], notes: [], ...more,
    });

    it('get an entry and their rank; a blank field wipes nothing', () => {
        const players = [...pool, player('d')];
        const next = addPlayers(entries(), [row('d', { round: '1', tier: '1', rank: '1' }), row('a', { tag: 'avoid' })], players);
        expect(order(next, players)[0]).toBe('d:1.1');
        expect(next.find(e => e.playerId === 'a')).toMatchObject({ round: 1, tier: 1, tag: 'avoid', position: 'QB' });
    });

    it('placing one stamps the time', () => {
        expect(placeEntry([], player('a'), { round: 2 })[0]).toMatchObject({ playerId: 'a', round: 2, updatedAt: expect.any(String) });
    });
});
