import { describe, it, expect, vi } from 'vitest';
import { repository } from '../../src/data/repository';
import { openEvaluations, readsStoredRemarks, remarksFor, remarksRead } from '../../src/utils/evaluations';

describe('an export', () => {
    const expert = { isAnonymous: false };

    it('has the remarks of players nobody has opened since the page loaded', async () => {
        await repository.set('evaluations/p_shut/remarks', 'local', { s_1: { n: [{ t: 'Late hands', a: 1, n: 1 }] } });
        repository.invalidate();
        expect(remarksFor('local', 'p_shut')).toEqual([]);
        expect(await remarksRead('local', expert, ['p_shut'])).toBe(true);
        expect(remarksFor('local', 'p_shut').map(r => r.text)).toEqual(['Late hands']);
    });

    it('reads nothing for a viewer, whose own need no read', async () => {
        const load = vi.spyOn(repository.adapter, 'load');
        expect(await remarksRead('v1', { isAnonymous: true }, ['p_shut'])).toBe(true);
        expect(load).not.toHaveBeenCalled();
        load.mockRestore();
    });

    it.each([
        ['a viewer, signed in anonymously', 'v1', { isAnonymous: true }, false],
        ['a confirmed expert', 'e1', { isAnonymous: false, isAllowed: true }, true],
        ['an expert whose access is unconfirmed', 'e1', { isAnonymous: false, isAllowed: false, unconfirmed: true }, true],
        ['nobody', null, null, false],
    ])('reads stored remarks for %s: %#', (_, ownerId, user, reads) => {
        expect(readsStoredRemarks(ownerId, user)).toBe(reads);
    });
});

describe('openEvaluations', () => {
    it('says when the remarks could not be read, so an export does not leave them out unnoticed', async () => {
        const load = vi.spyOn(repository.adapter, 'load').mockRejectedValueOnce(new Error('offline'));
        expect(await openEvaluations(['p_unreadable'])).toBe(false);
        load.mockRestore();
        expect(await openEvaluations(['p_unreadable'])).toBe(true);
    });
});
