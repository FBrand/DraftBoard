import { describe, it, expect, afterEach, vi } from 'vitest';
import { repository } from '../../src/data/repository';
import { invitePerson } from '../../src/utils/records';

describe('what an admin is told when an act could not be done', () => {
    afterEach(() => vi.restoreAllMocks());

    it.each([
        [{ code: 'unavailable' }, /could not be reached. Nothing was changed/],
        [{ code: 'permission-denied' }, /did not allow it. Nothing was changed/],
        [{ code: 'unavailable', unanswered: true }, /may have been done/],
    ])('%o', async (error, said) => {
        vi.spyOn(repository, 'commitNow').mockRejectedValue(Object.assign(new Error('x'), error));
        await expect(invitePerson('a@x', 'boss', null)).rejects.toThrow(said);
    });
});
