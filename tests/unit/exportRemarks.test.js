import { describe, it, expect } from 'vitest';
import { readsStoredRemarks } from '../../src/utils/evaluations';

describe('whether an export reads stored remarks', () => {
    it.each([
        ['a viewer, signed in anonymously', 'v1', { isAnonymous: true }, false],
        ['a confirmed expert', 'e1', { isAnonymous: false, isAllowed: true }, true],
        ['an expert whose access is unconfirmed', 'e1', { isAnonymous: false, isAllowed: false, unconfirmed: true }, true],
        ['nobody', null, null, false],
    ])('%s', (_, ownerId, user, reads) => {
        expect(readsStoredRemarks(ownerId, user)).toBe(reads);
    });
});
