/**
 * The test store as a signed-in expert sees a store: for tests of what an
 * expert does. Nobody signs in to the store the suite runs on, so without this
 * its user is a visitor. Call it after the file's own seeding: an expert has an
 * author record, which is where their season is kept.
 */
import { beforeAll, beforeEach, afterAll } from 'vitest';
import { repository } from '../../src/data/repository';

/**
 * @param {object} [options]
 * @param {string[]} [options.maintains]  roles of each season they hold, as
 *   publishing an official chart or writing the shared board takes
 */
export function asExpert({ maintains = [] } = {}) {
    beforeAll(() => { repository.adapter.isExpert = () => true; repository.adapter.signIn = true; });
    beforeEach(async () => {
        await repository.ready('authors');
        const id = repository.identity();
        if (!repository.get('authors', id)) await repository.set('authors', id, { n: 'Signed-in Expert' });
        if (!maintains.length) return;
        await repository.ready('maintainers');
        for (const season of repository.all('seasons').length ? Object.keys(await repository.ready('seasons')) : []) {
            for (const role of maintains) await repository.set('maintainers', `${season}_${role}`, { o: id });
        }
    });
    afterAll(() => { delete repository.adapter.isExpert; delete repository.adapter.signIn; });
}
