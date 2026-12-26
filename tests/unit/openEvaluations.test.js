import { describe, it, expect, vi } from 'vitest';
import { repository } from '../../src/data/repository';
import { openEvaluations } from '../../src/utils/evaluations';

describe('openEvaluations', () => {
    it('says when the remarks could not be read, so an export does not leave them out unnoticed', async () => {
        const load = vi.spyOn(repository.adapter, 'load').mockRejectedValueOnce(new Error('offline'));
        expect(await openEvaluations(['p_unreadable'])).toBe(false);
        load.mockRestore();
        expect(await openEvaluations(['p_unreadable'])).toBe(true);
    });
});
