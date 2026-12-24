import { describe, it, expect, beforeEach } from 'vitest';
import { picksFrom, reviewPickRows } from '../../src/utils/picksImport';
import { statusOf } from '../../src/utils/reviewRow';
import { repository } from '../../src/data/repository';
import { playerFields } from '../../src/data/fieldNames';
import { PLAYERS, loadRegistry } from '../../src/utils/playerRegistry';

const rows = [
    { playerId: 'p_known', name: 'Old Spelling', position: 'QB', school: '', pickNumber: 1, team: 'LV' },
    { playerId: null, name: 'New Man', position: 'WR', school: 'Iowa', pickNumber: 'UDFA', team: 'KC' },
];

beforeEach(async () => {
    globalThis.resetStorage();
    repository.invalidate();
    await repository.ready(PLAYERS);
    repository.set(PLAYERS, 'p_known', playerFields.lean({ name: 'Known Man', position: 'QB', draftYear: 2026, aliases: [], hidden: false }));
});

describe('loading picks', () => {
    it('writes nothing while the rows are reviewed', () => {
        expect(reviewPickRows(rows, 2026).map(r => statusOf(r.review))).toEqual(['perfect', 'new']);
        expect(loadRegistry()).toHaveLength(1);
    });

    it('gives every pick an id, keeping the pick and the stored name', () => {
        const [known, made] = picksFrom(reviewPickRows(rows, 2026));
        expect(known).toMatchObject({ playerId: 'p_known', name: 'Known Man', pickNumber: 1, team: 'LV' });
        expect(made).toMatchObject({ name: 'New Man', pickNumber: 'UDFA' });
        expect(loadRegistry().map(p => p.id).sort()).toEqual([known.playerId, made.playerId].sort());
    });
});
