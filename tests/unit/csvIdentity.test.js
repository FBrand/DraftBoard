import { describe, it, expect } from 'vitest';
import { identify } from '../../src/data/csv/identity';

/** docs/PLAN-CSV-2026-12-25.md, "Who is the same player". */
const row = (name, position, school, more = {}) => ({ name, position, school, id: null, year: null, file: 'f.csv', line: 1, ...more });
const run = rows => identify(rows.map((r, i) => (r.line === 1 ? { ...r, line: i + 2 } : r)));
const sizes = out => out.players.map(p => p.rows.length).sort();

describe('who is the same player', () => {
    it('an id decides, and two ids are never one player', () => {
        const out = run([
            row('A One', 'QB', 'X', { id: 'p_1' }), row('Other Name', 'QB', 'Y', { id: 'p_1' }),
            row('A One', 'QB', 'X', { id: 'p_2' }),
        ]);
        expect(out.players.map(p => p.id).sort()).toEqual(['p_1', 'p_2']);
    });

    it('name apart from case, punctuation and Jr, the school and a position that does not conflict', () => {
        const out = run([
            row('D.J. Moore Jr.', 'WR', 'Ball State'), row('dj moore', 'URA', 'ball state'),
            row('DJ Moore', 'WR.S', 'Ball State'),
        ]);
        expect(out.players).toHaveLength(1);
    });

    it('no nicknames, another school or a conflicting position make another player', () => {
        const out = run([
            row('Kevin Lee', 'WR', 'X'), row('KC Lee', 'WR', 'X'),
            row('Sam Fox', 'QB', 'X'), row('Sam Fox', 'QB', 'Y'),
            row('Al Ray', 'DL', 'X'), row('Al Ray', 'LB', 'X'),
        ]);
        expect(out.players).toHaveLength(6);
        expect(new Set(out.players.map(p => p.id)).size).toBe(6);
    });

    it('links through a position between two that conflict', () => {
        const out = run([row('Al Ray', 'DL', 'X'), row('Al Ray', 'LB', 'X'), row('Al Ray', 'EDGE', 'X')]);
        expect(sizes(out)).toEqual([3]);
    });

    it('a row joins the player with an id it fits', () => {
        const out = run([row('Al Ray', 'DL', 'X', { id: 'p_1' }), row('Al Ray', 'DL.3T', 'X')]);
        expect(out.players.map(p => p.id)).toEqual(['p_1']);
    });

    it('two stated years are two players, whatever links them', () => {
        const out = run([
            row('Al Ray', 'QB', 'X', { year: 2025 }), row('Al Ray', 'QB', 'X', { year: 2026 }), row('Al Ray', 'QB', 'X'),
        ]);
        expect(sizes(out)).toEqual([1, 1, 1]);
        expect(new Set(out.players.map(p => p.id)).size).toBe(3);
    });

    it('a row that says nothing joins the only one, and with several is a further player and listed', () => {
        expect(sizes(run([row('Al Ray', 'QB', 'X'), row('Al Ray', 'URA', 'X')]))).toEqual([2]);
        const out = run([row('Al Ray', 'QB', 'X'), row('Al Ray', 'CB', 'X'), row('Al Ray', 'URA', 'X')]);
        expect(sizes(out)).toEqual([1, 1, 1]);
        expect(new Set(out.players.map(p => p.id)).size).toBe(3);
        expect(out.problems.map(p => p.text).join()).toMatch(/could be one of several/);
    });

    it('a row without a school joins when exactly one player of that name fits', () => {
        expect(sizes(run([row('Al Ray', 'QB', 'X'), row('Al Ray', 'QB', '')]))).toEqual([2]);
        const out = run([row('Al Ray', 'QB', 'X'), row('Al Ray', 'QB', 'Y'), row('Al Ray', 'QB', '')]);
        expect(sizes(out)).toEqual([1, 1, 1]);
        expect(out.problems).toHaveLength(1);
    });

    it('keeps a position it does not know in one piece when only one row states a year', () => {
        expect(sizes(run([row('Al Ray', 'PK', 'X'), row('Al Ray', 'PK', 'X'), row('Al Ray', 'PK', 'X', { year: 2017 })]))).toEqual([3]);
        expect(sizes(run([row('Al Ray', 'PK', 'X', { year: 2017 }), row('Al Ray', 'PK', 'X', { year: 2026 })]))).toEqual([1, 1]);
    });

    it('says when one file has a player twice', () => {
        const out = run([row('Al Ray', 'QB', 'X'), row('Al Ray', 'QB', 'X')]);
        expect(out.problems).toEqual([{ file: 'f.csv', line: 3, text: expect.stringMatching(/twice/) }]);
    });

    it('gives the same ids whatever the order, and another spelling of the position', () => {
        const rows = [
            row('Al Ray', 'DL', 'X'), row('Al Ray', 'LB', 'X'), row('Al Ray', 'EDGE', 'X'),
            row('Bo Day', 'QB', 'X'), row('Bo Day', 'CB', 'X'), row('Bo Day', 'URA', 'X'), row('Bo Day', 'QB', ''),
            row('Cy Oak', 'WR', 'Y', { year: 2026 }), row('Cy Oak', 'WR', 'Y', { year: 2027 }), row('Cy Oak', 'WR', 'Y'),
        ].map((r, i) => ({ ...r, line: i + 2 }));
        const shape = list => identify(list).players
            .map(p => `${p.id}:${p.rows.map(r => r.line).sort((a, b) => a - b)}`).sort();
        const wanted = shape(rows);
        for (let turn = 1; turn < rows.length; turn += 1) {
            expect(shape([...rows.slice(turn), ...rows.slice(0, turn)])).toEqual(wanted);
            expect(shape([...rows.slice(turn), ...rows.slice(0, turn)].reverse())).toEqual(wanted);
        }
        const [alone] = identify([row('Al Ray', 'DL', 'X')]).players;
        expect(identify([row('Al Ray', 'EDGE', 'X')]).players[0].id).toBe(alone.id);
    });
});
