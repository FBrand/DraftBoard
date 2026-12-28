import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { repository } from '../../src/data/repository';
import { openBoards } from '../../src/utils/boardRegistry';
import { viewedSeason, setViewedSeason } from '../../src/utils/seasons';

/** The season an expert is looking at is in their record; a visitor's is the browser's. */
const KEY = 'viewed_season_v1';
let me;
let count = 0;
const expert = () => {
    vi.spyOn(repository, 'isExpert').mockReturnValue(true);
    vi.spyOn(repository, 'identity').mockReturnValue(me);
};
const record = () => repository.get('authors', me);
const viewed = () => viewedSeason()?.id;

beforeEach(async () => {
    globalThis.resetStorage();
    repository.invalidate();
    // Each test its own person: a page settles its season once per person.
    me = `a_${++count}`;
    await openBoards();
    await repository.ready('authors');
    await repository.set('seasons', 's_1', { y: 2025 });
    await repository.set('seasons', 's_2', { y: 2026 });
    await repository.set('settings', 'show', { s: 's_2', f: 's_2' });
    await repository.set('authors', me, { n: 'Me' });
});
afterEach(() => vi.restoreAllMocks());

describe('the season being viewed', () => {
    it('is kept in the browser for a visitor, and in no record', () => {
        setViewedSeason('s_1');

        expect(viewed()).toBe('s_1');
        expect(localStorage.getItem(KEY)).toBe('s_1');
        expect(record()).toEqual({ n: 'Me' });
    });

    it('is kept in an expert\x27s record, over what the browser says', () => {
        expert();
        setViewedSeason('s_1');
        expect(record()).toEqual({ n: 'Me', v: 's_1' });

        localStorage.setItem(KEY, 's_2');
        expect(viewed()).toBe('s_1');
    });

    it('stays for the life of the page when another device changes it', async () => {
        await repository.set('authors', me, { n: 'Me', v: 's_1' });
        expert();
        expect(viewed()).toBe('s_1');

        await repository.set('authors', me, { n: 'Me', v: 's_2' });
        expect(viewed()).toBe('s_1');
    });

    it('is the browser\x27s until the record is read, and where the record says nothing', async () => {
        localStorage.setItem(KEY, 's_1');
        expert();
        expect(viewed()).toBe('s_1');
        await repository.remove('authors', me);
        expect(viewed()).toBe('s_1');
    });
});
