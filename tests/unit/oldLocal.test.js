import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fromOldLocal, isOldLocal } from '../../src/utils/oldLocal';

/** A file exported by a build of `master`, with work in it: see the file's test for what. */
const file = JSON.parse(readFileSync('tests/fixtures/sessions/master.json', 'utf8'));
const published = JSON.parse(readFileSync('public/seed-snapshot.json', 'utf8')).collections;
const names = id => published.players[id]?.n;

describe('a file of the old local app', () => {
    const { own, drafts, settings } = fromOldLocal(file.data, published, 'v_me');

    it('is told from a file of somebody\x27s own work', () => {
        expect(isOldLocal(file.data)).toBe(true);
        expect(isOldLocal({ db_own_csv_v1: '{}' })).toBe(false);
    });

    it('keeps their tag, on the published player and board', () => {
        const entries = Object.entries(own['boards/b_consensus_s_2026/entries'] ?? {});
        expect(entries.map(([id, doc]) => [names(id), doc.g])).toEqual([['Fernando Mendoza', 'avoid']]);
    });

    it('keeps their own board, as theirs, with the player they added', () => {
        const boards = Object.values(own.boards);
        expect(boards.map(b => [b.l, b.o, b.a, b.s])).toEqual([['Mine', 'v_me', 'v_me', 's_2026']]);
        expect(own.players.p_zednewco.n).toBe('Zed Newcomer');
        expect(own[`boards/${Object.keys(own.boards)[0]}/entries`].p_zednewco.r).toBe(2);
        expect(Object.keys(own.players)).toEqual(['p_zednewco']);
    });

    it('keeps their roster as their own chart, the moved player on injured reserve', () => {
        const reserve = own['seasons/s_2026/charts/rosterState/scopes/v_me/bands'].reserve.s;
        expect(reserve.map(s => s.n)).toContain('Tyquan Thornton');
        expect(own['seasons/s_2026/charts/fa_state_v1/scopes/v_me/rows'], 'free agency was not touched').toBeUndefined();
    });

    it('keeps their draft, two picks', () => {
        expect(drafts.s_2026.draftedPlayers.map(p => [names(p.playerId), p.pickNumber, p.team]))
            .toEqual([['Arvell Reese', 1, 'LV'], ['Fernando Mendoza', 2, 'NYJ']]);
        expect(drafts.s_2026.currentPick).toBe(3);
    });

    it('makes nothing of what they did not change', () => {
        expect(Object.keys(own).filter(p => p.startsWith('evaluations/'))).toEqual([]);
        expect(Object.keys(own['boards/b_2026_dan/entries'] ?? {})).toEqual([]);
        expect(Object.keys(own['boards/b_2026_ryan/entries'] ?? {})).toEqual([]);
        expect(Object.keys(own.seasons ?? {})).toEqual([]);
        expect(Object.keys(settings).every(k => !k.startsWith('db_'))).toBe(true);
    });

    it('says what was taken and what was not', () => {
        expect(fromOldLocal(file.data, published, 'v_me').taken).toMatch(/1 board, 1 tag.*your roster.*a draft with 2 picks.*Not taken: corrections/);
    });

    const get = (data, key) => JSON.parse(data[key]);
    const seasonId = Object.keys(get(file.data, 'db_seasons'))[0];
    const boardOf = slug => Object.entries(get(file.data, 'db_boards')).find(([, b]) => b.g === slug)[0];
    const tags = own => Object.values(own['boards/b_consensus_s_2026/entries'] ?? {}).map(e => e.g);

    it('keeps what was changed before a season started much later', () => {
        const data = { ...file.data };
        const later = get(data, `db_seasons/${seasonId}/setup`).facts.at + 40 * 86_400_000;
        data.db_seasons = JSON.stringify({ ...get(data, 'db_seasons'), s_next: { y: 2027 } });
        data['db_seasons/s_next/setup'] = JSON.stringify({ facts: { at: later } });
        data.db_boards = JSON.stringify({ ...get(data, 'db_boards'), b_next: { g: 'consensus', l: 'Consensus', a: null, s: 's_next' } });
        data['db_boards/b_next/entries'] = JSON.stringify({ p_zednewco: { r: 1, e: later } });
        expect(tags(fromOldLocal(data, published, 'v_me').own)).toEqual(['avoid']);
    });

    it('takes a collection filled seconds after the rest as filled, not changed', () => {
        const data = { ...file.data };
        const key = `db_boards/${boardOf('dan')}/entries`;
        data[key] = JSON.stringify(Object.fromEntries(Object.entries(get(data, key)).map(([id, e]) => [id, { ...e, e: e.e + 6_000 }])));
        expect(fromOldLocal(data, published, 'v_me').own['boards/b_2026_dan/entries']).toBeUndefined();
    });

    it('takes a board rewritten in one go a day later as theirs, all of it', () => {
        const data = { ...file.data };
        const key = `db_boards/${boardOf('dan')}/entries`;
        data[key] = JSON.stringify(Object.fromEntries(Object.entries(get(data, key)).map(([id, e]) => [id, { ...e, e: e.e + 86_400_000 }])));
        // What differs from today's published board is what is theirs.
        expect(Object.keys(fromOldLocal(data, published, 'v_me').own['boards/b_2026_dan/entries'] ?? {}).length).toBeGreaterThan(100);
    });

    it('takes a ranking or tag they cleared as their change', () => {
        const data = { ...file.data };
        const key = `db_boards/${boardOf('dan')}/entries`;
        const [id, entry] = Object.entries(get(data, key)).find(([, e]) => e.r != null);
        const { r: _round, i: _tier, ...cleared } = entry;
        data[key] = JSON.stringify({ ...get(data, key), [id]: { ...cleared, e: entry.e + 90_000 } });
        expect(Object.values(fromOldLocal(data, published, 'v_me').own['boards/b_2026_dan/entries'] ?? {}).map(e => e.r)).toEqual([null]);
    });

    it('makes no players of those renamed since, whom they never touched', () => {
        const renamed = structuredClone(published);
        Object.values(renamed.players).filter(p => ['Arvell Reese', 'Caleb Downs'].includes(p.n)).forEach((p) => { p.n = `${p.n} Junior Renamed`; });
        const { own } = fromOldLocal(file.data, renamed, 'v_me');
        expect(Object.values(own.players).map(p => p.n)).not.toContain('Caleb Downs');
        for (const path of ['boards/b_2026_dan/entries', 'boards/b_2026_ryan/entries']) expect(own[path]).toBeUndefined();
    });
});
