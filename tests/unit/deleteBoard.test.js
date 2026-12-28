import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { seedApp } from './seedForTests';
import { repository } from '../../src/data/repository';
import { createBoard, deleteBoard, isOwnBoard, listBoards, allBoards, boardById } from '../../src/utils/boardRegistry';
import { backupFile } from '../../src/utils/backupFile';
import { restorePlan } from '../../src/utils/restore';

/** A board of one's own is deleted: its rankings go, and no list shows it. */
const me = 'a_me';
const expert = () => {
    vi.spyOn(repository, 'isExpert').mockReturnValue(true);
    vi.spyOn(repository, 'identity').mockReturnValue(me);
};
const entries = id => repository.docs(`boards/${id}/entries`) ?? {};
const make = async (label, more) => {
    const made = await createBoard({ label, authorId: me, entries: [{ playerId: 'p_1', position: 'QB', round: 1 }], ...more });
    await repository.ready(`boards/${made.id}/entries`);
    return made;
};

beforeEach(async () => {
    globalThis.resetStorage();
    repository.invalidate();
    await seedApp();
});
afterEach(() => vi.restoreAllMocks());

describe.each([['a visitor', () => {}], ['an expert', expert]])('%s deleting a board', (_, become) => {
    beforeEach(() => become());

    it('takes it out of every list and empties it', async () => {
        const made = await make('Mine');
        const others = listBoards().filter(b => b.id !== made.id).map(b => b.id);

        expect(await deleteBoard(made.id)).toBe(true);
        expect(entries(made.id)).toEqual({});
        expect(boardById(made.id)).toBeNull();
        expect(listBoards().map(b => b.id)).toEqual(others);
        expect(allBoards().map(b => b.id)).not.toContain(made.id);
    });

    it('keeps its link taken, so that a restore cannot make two of one', async () => {
        const made = await make('Mine');
        await deleteBoard(made.id);

        expect((await make('Mine')).slug).not.toBe(made.slug);
    });

    it('leaves a board that is not theirs', async () => {
        for (const { id } of listBoards()) {
            expect(isOwnBoard(boardById(id))).toBe(false);
            expect(await deleteBoard(id)).toBe(false);
        }
    });
});

describe('an expert\x27s delete', () => {
    beforeEach(expert);

    it('is not for a board they hold under another author\x27s name, nor one of theirs somebody else holds', async () => {
        const claimed = await make('Claimed', { authorId: 'a_other' });
        await repository.update('boards', claimed.id, { o: me });
        const taken = await make('Taken');
        await repository.update('boards', taken.id, { o: 'a_other' });

        expect(await deleteBoard(claimed.id)).toBe(false);
        expect(await deleteBoard(taken.id)).toBe(false);
    });

    it('does nothing where the database does not answer', async () => {
        const made = await make('Mine');
        vi.spyOn(repository, 'commitNow').mockRejectedValue(Object.assign(new Error('x'), { code: 'unavailable' }));

        await expect(deleteBoard(made.id)).rejects.toThrow(/Nothing was changed/);
        expect(boardById(made.id)).not.toBeNull();
        expect(Object.keys(entries(made.id))).toEqual(['p_1']);
    });

    it('leaves it out of a backup, and a restore of an earlier one brings it back', async () => {
        const made = await make('Mine');
        const before = JSON.parse(await backupFile());
        await deleteBoard(made.id);
        const after = JSON.parse(await backupFile());

        expect(after.data.boards[made.id]).toBeUndefined();
        expect(after.data[`boards/${made.id}/entries`]).toBeUndefined();

        const offered = (await restorePlan(before)).find(p => p.key === `boards/${made.id}/entries:missing`);
        expect(offered).toMatchObject({ on: true, label: expect.stringMatching(/Mine.*deleted/) });
        await offered.apply();
        await repository.ready(`boards/${made.id}/entries`);
        expect(boardById(made.id)).toMatchObject({ label: 'Mine' });
        expect(Object.keys(entries(made.id))).toEqual(['p_1']);
    });
});
