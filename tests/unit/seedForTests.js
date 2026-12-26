import { repository } from '../../src/data/repository';
import { openBoards } from '../../src/utils/boardRegistry';
import { seasonFields, boardFields, authorFields } from '../../src/data/fieldNames';
import { prefixedId } from '../../src/utils/ids';
import { SEASONS, AUTHORS, AUTHOR_NAMES, BOARDS_COLLECTION, EMAIL2AUTHOR } from '../../src/utils/records';

/**
 * A season with its boards and nothing on them, for a test that needs one: the
 * app's loader creates nothing, and the data files are more than most tests want.
 */
export async function seedApp() {
    await openBoards();          // loads; writes nothing
    const at = new Date().toISOString();
    const taken = new Set();
    const id = (prefix) => { const made = prefixedId(prefix, taken); taken.add(made); return made; };
    const season = id('s');
    const boards = ['Consensus', 'Dan', 'Ryan'].map((label, order) => ({
        id: id('b'), label, order, authorId: order ? id('a') : null,
    }));
    const analysts = boards.filter(b => b.authorId);

    await Promise.all([
        repository.set(SEASONS, season, seasonFields.lean({ year: 2026, status: 'current', seeded: true, createdAt: at })),
        repository.commit(AUTHORS, analysts.map(b => ({
            id: b.authorId,
            doc: authorFields.lean({ name: b.label, email: `${b.label.toLowerCase()}@draftboard.local`, createdAt: at }),
        }))),
        repository.commit(BOARDS_COLLECTION, boards.map(({ id: boardId, label, order, authorId }) => ({
            id: boardId,
            doc: boardFields.lean({
                slug: label.toLowerCase(), label, order, authorId, ownerId: null, seasonId: season, createdAt: at,
                ...(authorId ? { visibility: 'public' } : {}),
            }),
        }))),
        repository.commit(EMAIL2AUTHOR, analysts.map(b => ({
            id: `${b.label.toLowerCase()}@draftboard.local`, doc: { invitedBy: 'seed', invitedAt: at },
        }))),
        repository.commit(AUTHOR_NAMES, analysts.map(b => ({ id: b.authorId, doc: { n: b.label } }))),
        repository.set('settings', 'show', { s: season, f: season, by: 'seed', at }),
    ]);
    repository.invalidate();     // written underneath the caches openBoards filled
    await openBoards();
}
