import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { repository } from '../../src/data/repository';
import { restorePlan } from '../../src/utils/restore';

// Put back: the files that share this one's modules are not all experts.
const { isExpert } = repository.adapter;
afterAll(() => { repository.adapter.isExpert = isExpert; });
beforeEach(async () => {
    globalThis.resetStorage();
    repository.invalidate();
    repository.adapter.isExpert = () => true;
    await repository.set('authors', repository.identity(), { n: 'Me', e: 'a@x' });
    await repository.set('admins', 'a@x', { addedBy: 'x' });
});

describe('restoring the shared settings', () => {
    it('leaves what the file does not put back: column order, line-up, compatible positions', async () => {
        await repository.set('settings', 'app', { position_value_v1: 'now', column_order_v1: 'mine', position_lineup_v1: 'mine', position_compatible_v1: 'mine' });
        const places = await restorePlan({ format: 'draftboard-session', version: 2, exportedAt: '2026-01-01T00:00:00.000Z',
            owner: { id: repository.identity() }, data: { settings: { app: { position_value_v1: 'then' } } } });
        await places.find(p => p.key === 'settings:different').apply();
        expect(repository.get('settings', 'app')).toEqual({
            position_value_v1: 'then', column_order_v1: 'mine', position_lineup_v1: 'mine', position_compatible_v1: 'mine',
        });
    });
});
