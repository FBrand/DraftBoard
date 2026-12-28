import { describe, it, expect, beforeEach } from 'vitest';
import { createLayeredAdapter } from '../../src/data/layeredAdapter';
import { viewerLayer } from '../../src/data/viewerLayer';
import { seedApp } from './seedForTests';
import { repository } from '../../src/data/repository';
import { createBoard, listBoards } from '../../src/utils/boardRegistry';
import { placeOnBoard, mayPlace } from '../../src/utils/boardPlayers';
import { asCopies } from '../../src/utils/oldLocal';
import { leftOut } from '../../src/utils/appSession';

/** A visitor changes only boards made in their browser; to change another, they copy it. */
const entries = id => repository.docs(`boards/${id}/entries`) ?? {};

describe('what a visitor may change', () => {
    beforeEach(async () => {
        globalThis.resetStorage();
        repository.invalidate();
        await seedApp();
    });

    it('is not a published board', async () => {
        const [{ id }] = listBoards();
        await repository.ready(`boards/${id}/entries`);
        placeOnBoard(id, { id: 'p_1', name: 'One', position: 'QB' }, { round: 1, tier: 1 });

        expect(mayPlace(id)).toBe(false);
        expect(entries(id)).toEqual({});
    });

    it('is their copy of it', async () => {
        const [{ id }] = listBoards();
        const made = await createBoard({ label: 'Mine', copyOf: id });
        await repository.ready(`boards/${made.id}/entries`);
        placeOnBoard(made.id, { id: 'p_1', name: 'One', position: 'QB' }, { round: 1, tier: 1 });

        expect(mayPlace(made.id)).toBe(true);
        expect(entries(made.id).p_1).toMatchObject({ r: 1 });
    });
});

describe('what a browser kept over a published board', () => {
    const remote = {
        boards: { b_pub: { l: 'Experts', a: 'u1' } },
        'boards/b_pub/entries': { p_1: { r: 1 } },
    };
    const layered = () => createLayeredAdapter({ load: async path => remote[path] ?? {} }, { canWrite: () => false, layer: viewerLayer });

    it('is not shown, on a player they ranked or on one only they did', async () => {
        const store = layered();
        await store.load('boards');
        await store.set('boards/b_pub/entries', 'p_1', { r: 5 });
        await store.set('boards/b_pub/entries', 'p_2', { r: 2 });

        expect(await store.load('boards/b_pub/entries')).toEqual({ p_1: { r: 1 } });
    });

    it('is shown on a board of their own', async () => {
        const store = layered();
        await store.load('boards');
        await store.set('boards', 'b_own', { l: 'Mine' });
        await store.set('boards/b_own/entries', 'p_1', { r: 5 });

        expect(await store.load('boards/b_own/entries')).toEqual({ p_1: { r: 5 } });
    });
});

describe('a visitor\x27s old-app changes to a published board', () => {
    const published = {
        boards: { b_pub: { g: 'dan', l: 'Dan', a: 'u1', s: 's_1', o: 'u1' } },
        'boards/b_pub/entries': { p_1: { r: 1, i: 1 }, p_2: { r: 2, g: 'like' }, p_3: { r: 3 } },
    };

    it('become their copy of it, with the rest as published', () => {
        const own = asCopies({
            'boards/b_pub/entries': { p_1: { r: 4, i: 2 }, p_2: { g: null }, p_new: { r: 6 } },
            'boards/b_own/entries': { p_9: { r: 1 } },
        }, published, 'v_me');

        expect(own.boards.b_pub_mine).toEqual({ g: 'dan-mine', l: 'Dan (mine)', a: 'v_me', o: 'v_me', s: 's_1', h: true });
        expect(own['boards/b_pub_mine/entries']).toEqual({ p_1: { r: 4, i: 2 }, p_2: { r: 2 }, p_3: { r: 3 }, p_new: { r: 6 } });
        expect(own['boards/b_pub/entries']).toBeUndefined();
        expect(own['boards/b_own/entries']).toEqual({ p_9: { r: 1 } });
    });
});

describe('a newer file with changes to published boards', () => {
    const file = own => JSON.stringify({
        format: 'draftboard-session', version: 2, owner: { id: 'v_me' },
        data: { boards: { b_pub: { l: 'Dan' } } }, own,
    });

    it('says before the import that they will not be shown', () => {
        expect(leftOut(file({ 'boards/b_pub/entries': { p_1: { r: 4 } } }))).toMatch(/copy the board/i);
        expect(leftOut(file({ 'boards/b_own/entries': { p_1: { r: 4 } } }))).toBeNull();
    });
});
