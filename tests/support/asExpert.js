/**
 * The test store as a signed-in expert sees a store: for tests of what an
 * expert does. Nobody signs in to the store the suite runs on, so without this
 * its user is a visitor. Call it after the file's own seeding: an expert has an
 * author record, which is where their season is kept.
 */
import { beforeAll, beforeEach, afterAll } from 'vitest';
import { repository } from '../../src/data/repository';

export function asExpert() {
    beforeAll(() => { repository.adapter.isExpert = () => true; repository.adapter.signIn = true; });
    beforeEach(async () => {
        await repository.ready('authors');
        const id = repository.identity();
        if (!repository.get('authors', id)) await repository.set('authors', id, { n: 'Signed-in Expert' });
    });
    afterAll(() => { delete repository.adapter.isExpert; delete repository.adapter.signIn; });
}
