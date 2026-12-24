import { describe, it, expect, beforeEach } from 'vitest';
import { formatUdfaList, parseUdfaList, reviewUdfaRows, signingsFrom, UDFA_COLUMNS } from '../../src/utils/udfaList';
import { statusOf } from '../../src/utils/reviewRow';
import { repository } from '../../src/data/repository';
import { PLAYERS, loadRegistry } from '../../src/utils/playerRegistry';

beforeEach(async () => {
    globalThis.resetStorage();
    repository.invalidate();
    await repository.ready(PLAYERS);
});

describe('the signed-UDFA file', () => {
    it('starts with id, name, position, school and keeps a missing club missing', () => {
        const text = formatUdfaList([{ playerId: 'p_1', name: 'Smith, Bob', position: 'WR', school: 'Iowa', team: null }]);
        expect(text.split('\n')[0]).toBe(UDFA_COLUMNS.join(','));
        expect(parseUdfaList(text)[0]).toMatchObject({ id: 'p_1', name: 'Smith, Bob', team: '' });
    });

    it('creates nobody until the rows are confirmed', () => {
        const reviewed = reviewUdfaRows(parseUdfaList('name,position,school\nNew Man,WR,Iowa'));
        expect(statusOf(reviewed[0].review)).toBe('new');
        expect(loadRegistry()).toHaveLength(0);

        const [signing] = signingsFrom(reviewed);
        expect(signing).toMatchObject({ name: 'New Man', team: expect.stringMatching(/\w/), arrival: 'UDFA' });
        expect(loadRegistry().map(p => p.id)).toEqual([signing.id]);
    });
});
