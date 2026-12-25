import { describe, it, expect } from 'vitest';
import { loadTagIndex, tagFor } from '../../src/hooks/usePlayerTags.js';

// Runs once per rendered card on the Draft/UDFA board; plain functions so it is
// testable without rendering anything.
describe('the tag a card shows', () => {
    const loaded = loadTagIndex([
        { playerId: 'p1', name: 'Diego Pounds', position: 'OT', tag: 'like' },
        { playerId: 'p2', name: 'Diego Pounds', position: 'DT', tag: 'avoid' },
    ]);

    it('goes by id, for two players of one name', () => {
        expect(tagFor({ id: 'p2' }, loaded)).toBe('avoid');
        expect(tagFor({ playerId: 'p1' }, loaded)).toBe('like');
    });

    it('is nobody else\'s: a namesake with no entry, or no id, shows none', () => {
        expect(tagFor({ id: 'p9', name: 'Diego Pounds', position: 'OT' }, loaded)).toBeNull();
        expect(tagFor({ name: 'Diego Pounds', position: 'OT' }, loaded)).toBeNull();
    });
});
