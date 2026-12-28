import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { seedApp } from './seedForTests';
import { repository } from '../../src/data/repository';
import { createBoard, boardById, listBoards } from '../../src/utils/boardRegistry';
import { openRegistry } from '../../src/utils/playerRegistry';
import { entryFields, playerFields } from '../../src/data/fieldNames';
import { signedInExperts } from '../../src/utils/people';

/** A new board comes filled, in one write: from another board, from a file's rows, or empty. */
const me = 'a_me';
let source;
const entries = id => repository.docs(`boards/${id}/entries`) ?? {};
const expert = () => {
    vi.spyOn(repository, 'isExpert').mockReturnValue(true);
    vi.spyOn(repository, 'identity').mockReturnValue(me);
};
const entry = fields => entryFields.lean(fields);

beforeEach(async () => {
    globalThis.resetStorage();
    repository.invalidate();
    await seedApp();
    await openRegistry();
    for (const id of ['p_1', 'p_2', 'p_3', 'p_4']) {
        await repository.set('players', id, playerFields.lean({ name: id, position: 'DL' }));
    }
    source = listBoards()[0].id;
    await repository.commit(`boards/${source}/entries`, [
        ['p_1', { round: 1, tier: 2, withinGroup: 3, position: 'DL' }],
        ['p_2', { tag: 'like', position: 'DL' }],
        ['p_3', { position: 'EDGE' }],
        ['p_4', { position: 'DL' }],
    ].map(([id, fields]) => ({ id, doc: entry(fields) })));
});
afterEach(() => vi.restoreAllMocks());

describe('a copy', () => {
    it('takes what the board says: place, tag and reading of the position', async () => {
        const made = await createBoard({ label: 'Mine', copyOf: source });

        expect(entries(made.id)).toEqual({ p_1: entries(source).p_1, p_2: entries(source).p_2, p_3: entries(source).p_3 });
        expect(boardById(made.id).entriesStampedAt).toBeGreaterThan(0);
    });

    it('is an expert\x27s own, written with its entries in one go', async () => {
        expert();
        const once = vi.spyOn(repository, 'commitNow');
        const made = await createBoard({ label: 'Mine', authorId: me, visibility: 'private', copyOf: source });

        expect(made).toMatchObject({ authorId: me, ownerId: me, visibility: 'private' });
        expect(once).toHaveBeenCalledTimes(1);
        expect(once.mock.calls[0][0].map(i => i.collection))
            .toEqual(['boards', ...Array(3).fill(`boards/${made.id}/entries`)]);
    });

    it('for another expert is held by nobody', async () => {
        expert();
        const made = await createBoard({ label: 'Theirs', authorId: 'a_other', copyOf: source });

        expect(made).toMatchObject({ authorId: 'a_other', ownerId: null, visibility: 'expert' });
        await repository.ready(`boards/${made.id}/entries`);
        expect(Object.keys(entries(made.id))).toHaveLength(3);
    });

    it('is a visitor\x27s own whoever they ask for, and needs no author record', async () => {
        const authors = () => Object.keys(repository.docs('authors') ?? {}).length;
        const before = authors();
        const made = await createBoard({ label: 'Mine', authorId: 'a_other', copyOf: source });

        expect(made).toMatchObject({ authorId: repository.identity(), ownerId: repository.identity(), madeHere: true });
        expect(authors()).toBe(before);
    });

    it('larger than one write takes is refused, and nothing is made', async () => {
        expert();
        const many = Array.from({ length: 500 }, (_, i) => ({ playerId: `p_many${i}`, round: 1 }));
        const before = listBoards().length;

        await expect(createBoard({ label: 'Big', authorId: me, entries: many })).rejects.toThrow('499');
        expect(listBoards()).toHaveLength(before);
    });
});

describe('a board from rows of a file', () => {
    it('holds the ones that say something', async () => {
        const made = await createBoard({ label: 'File', entries: [
            { playerId: 'p_1', position: 'DL', round: 2, tier: 1, withinGroup: 1 },
            { playerId: 'p_4', position: 'DL', round: null, tier: null },
        ] });

        expect(Object.keys(entries(made.id))).toEqual(['p_1']);
        expect(entryFields.fat(entries(made.id).p_1)).toMatchObject({ round: 2, tier: 1 });
    });
});

describe('who a board may be made for', () => {
    it('is the experts who have signed in', async () => {
        await repository.commit('authors', [
            { id: 'u1', doc: { n: 'Zed', e: 'zed@example.com' } },
            { id: 'u2', doc: { n: 'Amy', e: 'amy@example.com' } },
            { id: 'u3', doc: { n: 'Gone', e: 'gone@example.com', x: 1 } },
            { id: 'u4', doc: { n: 'Label only' } },
        ]);

        expect(signedInExperts().map(a => a.name)).toEqual(['Amy', 'Zed']);
    });
});
