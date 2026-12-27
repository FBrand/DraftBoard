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
});
