import { describe, it, expect } from 'vitest';
import { defaultName } from '../../src/utils/people';

describe('what an expert is called until they say', () => {
    it.each([
        ['their first name', { displayName: '  Ryan   Tracy ', email: 'rt@example.com' }, 'Ryan'],
        ['the one word of it', { displayName: 'Dan', email: 'd@example.com' }, 'Dan'],
        ['what stands before the @, never the address', { displayName: '', email: 'second.scout@example.com' }, 'second.scout'],
        ['40 characters at most', { displayName: 'A'.repeat(130) }, 'A'.repeat(40)],
        ['something, with nothing to go by', {}, 'Expert'],
    ])('is %s', (_, user, name) => {
        expect(defaultName(user)).toBe(name);
    });
});
