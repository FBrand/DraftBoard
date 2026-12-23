import { describe, it, expect, beforeEach } from 'vitest';
import { seedApp } from './seedForTests';
import { repository, createRepository } from '../../src/data/repository';
import { resolve, byId, merge, openRegistry } from '../../src/utils/playerRegistry';
import { addRemark, remarksFor, removeRemark, openEvaluations } from '../../src/utils/evaluations';
import { addProspect, savePlayerEdit, deletePlayer, applyProspects } from '../../src/utils/prospects';
import { listBoards } from '../../src/utils/boardRegistry';
import { writeEntries, readEntries } from '../../src/data/boardEntries';
import { boardFromEntries } from '../../src/data/boardPool';
import { markSeason } from '../../src/utils/seasonPlayers';

/** One test for each thing the code audit of 9d1b2b6 reproduced. */
beforeEach(async () => {
    globalThis.resetStorage();
    repository.invalidate();
    await seedApp();
    await openRegistry();
});

const settle = () => new Promise(r => setTimeout(r, 20));

describe('a merge', () => {
    it('keeps the seasons either record was used in, and deletes the remark asked for', async () => {
        const keep = resolve({ name: 'Kept One', position: 'OT', school: 'A' });
        const gone = resolve({ name: 'Other One', position: 'IOL', school: 'B' });
        markSeason([gone], 's_old');
        markSeason([keep], 's_new');
        await openEvaluations([keep, gone]);
        addRemark('dan', keep, 'note', 'KEPT-1', null);
        addRemark('dan', gone, 'note', 'OTHER-1', null);
        await merge(keep, gone);

        expect(byId(keep).usedIn).toEqual(expect.arrayContaining(['s_old', 's_new']));
        const ids = remarksFor('dan', keep).map(r => r.id);
        expect(new Set(ids).size).toBe(2);
        removeRemark('dan', keep, remarksFor('dan', keep).find(r => r.text === 'OTHER-1').id);
        await settle();
        expect(remarksFor('dan', keep).map(r => r.text)).toEqual(['KEPT-1']);
    });
});

describe('correcting a school', () => {
    it('leaves the position alone when the edit does not name one', () => {
        addProspect({ name: 'Pool Tackle', position: 'OT', school: 'Wrong' });
        savePlayerEdit({ name: 'Pool Tackle', position: 'LT', school: 'Wrong' }, { name: 'Pool Tackle', school: 'Right' });
        expect(applyProspects([]).find(p => p.name === 'Pool Tackle')).toMatchObject({ position: 'OT', school: 'Right' });
    });
});

describe('a removed player', () => {
    it('is shown by no board that still holds an entry for him', () => {
        const boardId = listBoards()[0].id;
        const id = addProspect({ name: 'Gone Tomorrow', position: 'QB', school: 'T' });
        writeEntries(boardId, [...readEntries(boardId), { playerId: id, name: 'Gone Tomorrow', position: 'QB' }]);
        expect(boardFromEntries(boardId).map(p => p.id)).toContain(id);
        deletePlayer({ id, name: 'Gone Tomorrow', position: 'QB', school: 'T' });
        expect(boardFromEntries(boardId).map(p => p.id)).not.toContain(id);
    });
});

const fake = (overrides = {}) => ({
    name: 'fake',
    async load() { return { a: { n: 'first read' } }; },
    async set() {},
    async remove() {},
    watch: () => () => {},
    isExpert: () => true,
    ...overrides,
});

describe('a refusal', () => {
    it('does not undo what was saved earlier in a collection nobody follows', async () => {
        let deny = false;
        const repo = createRepository(fake({
            async set() { if (deny) throw Object.assign(new Error('no'), { code: 'permission-denied' }); },
        }));
        await repo.ready('notes');
        await repo.set('notes', 'a', { n: 'saved' });
        deny = true;
        await repo.set('notes', 'b', { n: 'refused' });
        expect(repo.get('notes', 'a')).toEqual({ n: 'saved' });
        expect(repo.get('notes', 'b')).toBeFalsy();
    });
});

describe('loading everybody', () => {
    const narrowed = (fail) => {
        const state = { narrowed: false, loads: 0 };
        const adapter = fake({
            scope(path, field) { state.narrowed = !!field; },
            async load() {
                state.loads += 1;
                await settle();
                return state.narrowed ? { in: {} } : (fail.on ? {} : { in: {}, out: {} });
            },
            readFailed: () => fail.on && !state.narrowed,
        });
        return { state, repo: createRepository(adapter) };
    };

    it('makes a second caller wait for the same load', async () => {
        const { repo, state } = narrowed({ on: false });
        repo.scope('players', 'z', 's');
        await repo.ready('players');
        const first = repo.unscope('players');
        const second = repo.unscope('players');
        await second;
        expect(Object.keys(repo.docs('players'))).toEqual(['in', 'out']);
        await first;
        expect(state.loads).toBe(2);
    });

    it('rejects when it fails, and can be tried again', async () => {
        const fail = { on: true };
        const { repo, state } = narrowed(fail);
        repo.scope('players', 'z', 's');
        await repo.ready('players');
        await expect(repo.unscope('players')).rejects.toThrow(/every player/);
        expect(state.narrowed).toBe(true);
        fail.on = false;
        await repo.unscope('players');
        expect(Object.keys(repo.docs('players'))).toEqual(['in', 'out']);
    });
});
