import { describe, it, expect, beforeEach } from 'vitest';
import { unidentified, withIds } from '../../src/utils/sessionIds';
import { createRow, choose, NEW } from '../../src/utils/reviewRow';
import { playerFields } from '../../src/data/fieldNames';

beforeEach(() => globalThis.resetStorage());

const love = playerFields.lean({ name: 'Jeremiyah Love', position: 'RB', school: 'Notre Dame', draftYear: 2026 });
const ENTRIES = 'db_boards/b1/entries';
const ROWS = 'db_seasons/s1/charts/rosterState/scopes/local/rows';
const BANDS = 'db_seasons/s1/charts/rosterState/scopes/local/bands';

const file = () => JSON.stringify({
    format: 'draftboard-session',
    version: 1,
    data: Object.fromEntries(Object.entries({
        db_players: { p_love: love },
        db_boards: { b1: { s: 's1' } },
        db_seasons: { s1: { y: 2026 } },
        [ENTRIES]: { 'jeremiyah love|RB': { p: 'RB', r: 1 } },
        [ROWS]: { rb: { l: 'RB', s: [null, { n: 'Jeremiyah Love', z: '53' }, { n: 'Nobody Known' }] } },
        [BANDS]: { cuts: { s: [{ n: 'Left Out' }] } },
        own_draft_s1: { on: true, draftedPlayers: [{ name: 'Jeremiyah Love', position: 'RB', pickNumber: 3 }] },
    }).map(([k, v]) => [k, JSON.stringify(v)])),
});

const reviewed = (old, choices) => old.rows
    .filter(r => r.name !== 'Left Out')
    .map(r => ({
        ...r,
        review: choose(createRow('session', { name: r.name, position: r.position, school: r.school },
            { draftYear: r.draftYear ?? '' }, old.players, old.players), choices[r.name] ?? NEW),
    }));

const read = (text, key) => JSON.parse(JSON.parse(text).data[key]);

describe('a full-session file from before ids', () => {
    it('asks once for each player it names without an id', () => {
        const old = unidentified(file());
        expect(old.rows.map(r => r.name.toLowerCase()).sort())
            .toEqual(['jeremiyah love', 'left out', 'nobody known']);
    });

    it('writes the chosen ids in, makes the new players and removes what was left out', () => {
        const old = unidentified(file());
        const choices = Object.fromEntries(old.rows.map(r => [r.name,
            r.name.toLowerCase() === 'jeremiyah love' ? 'p_love' : NEW]));
        const out = withIds(file(), reviewed(old, choices));

        expect(Object.keys(read(out, ENTRIES))).toEqual(['p_love']);
        const slots = read(out, ROWS).rb.s;
        expect(slots[0]).toBeNull();
        expect(slots[1]).toMatchObject({ i: 'p_love', z: '53' });
        expect(read(out, own()).draftedPlayers[0].playerId).toBe('p_love');
        expect(read(out, BANDS).cuts.s).toEqual([]);

        const players = read(out, 'db_players');
        const made = Object.entries(players).find(([, p]) => p.n === 'Nobody Known');
        expect(slots[2].i).toBe(made[0]);
        expect(players.p_love.z).toEqual(['s1']);
        expect(players.p_love.i).toEqual(['s1']);
        expect(unidentified(out)).toBeNull();
    });

    it('asks nothing of a file that has its ids, or one it cannot read', () => {
        expect(unidentified('not json')).toBeNull();
        expect(unidentified(JSON.stringify({ format: 'draftboard-session', data: {} }))).toBeNull();
    });
});

function own() { return 'own_draft_s1'; }
