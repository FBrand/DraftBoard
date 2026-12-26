import { describe, it, expect, afterEach, vi } from 'vitest';
import { repository } from '../../src/data/repository';
import { mayViewBoard } from '../../src/utils/boardRegistry';
import { asExpert } from '../support/asExpert';

asExpert();

/** One rule for every view that offers a board. */
const as = (who, { live = true } = {}) => {
    vi.spyOn(repository, 'isLive').mockReturnValue(live);
    vi.spyOn(repository, 'canSignIn').mockReturnValue(live);
    vi.spyOn(repository, 'isExpert').mockReturnValue(who !== 'viewer');
    vi.spyOn(repository, 'identity').mockReturnValue(who === 'viewer' ? null : who);
};
afterEach(() => vi.restoreAllMocks());

const board = (visibility, ownerId = 'ryan') => ({ authorId: 'ryan', ownerId, visibility });

describe('who may see a board', () => {
    it.each([
        ['a viewer', 'viewer', [true, false, false, false]],
        ['another expert', 'dan', [true, true, false, false]],
        ['its owner', 'ryan', [true, true, true, true]],
    ])('%s', (_, who, expected) => {
        as(who);
        expect(['public', 'expert', 'private', undefined].map(v => mayViewBoard(board(v))))
            .toEqual([expected[0], expected[1], expected[2], who === 'viewer' ? false : true]);
    });

    it('shows a shared board to all, and an orphaned one to every expert', () => {
        as('viewer');
        expect(mayViewBoard({ authorId: null })).toBe(true);
        expect(mayViewBoard(board('private', null))).toBe(false);
        as('dan');
        expect(mayViewBoard(board('private', null))).toBe(true);
    });

    it('hides nothing where there is nobody to hide from', () => {
        as('viewer', { live: false });
        expect(mayViewBoard(board('private'))).toBe(true);
    });
});
