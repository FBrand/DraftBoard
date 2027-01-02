import { describe, it, expect, beforeEach } from 'vitest';
import { repository } from '../../src/data/repository';
import {
    PLAYERS, openRegistry, resolveAll, byId, fillMany, setFacts, clearRegistry, rename, setHidden,
} from '../../src/utils/playerRegistry';

async function freshRegistry(candidates) {
    globalThis.resetStorage();
    repository.invalidate?.();
    await openRegistry();
    clearRegistry();
    await openRegistry();
    return resolveAll(candidates);
}

describe('fillMany', () => {
    beforeEach(() => { globalThis.resetStorage(); });

    it('fills a blank field from the seed', async () => {
        const [id] = await freshRegistry([{ name: 'Fernando Mendoza', position: 'QB' }]);

        fillMany([{ id, base: { school: 'Indiana' }, facts: { draftRound: 1, draftPick: 1, team: 'LV' } }]);

        expect(byId(id)).toMatchObject({ school: 'Indiana', draftRound: 1, draftPick: 1, team: 'LV' });
    });

    it('never overwrites what somebody entered in the app', async () => {
        const [id] = await freshRegistry([{ name: 'Fernando Mendoza', position: 'QB', school: 'Indiana' }]);
        setFacts(id, { draftRound: 2 });

        fillMany([{ id, base: { school: 'Wrong State' }, facts: { draftRound: 1 } }]);

        // A seed is seed data; a correction is a deliberate act and outranks it.
        expect(byId(id)).toMatchObject({ school: 'Indiana', draftRound: 2 });
    });

    it('ignores an id that is on no board', () => {
        expect(fillMany([{ id: 'p_nobody', facts: { draftRound: 1 } }])).toBe(0);
    });

    it('reports how many records it actually changed, not how many it was offered', async () => {
        const ids = await freshRegistry([
            { name: 'A Player', position: 'QB' },
            { name: 'B Player', position: 'RB', school: 'Known' },
        ]);

        const changed = fillMany([
            { id: ids[0], base: { school: 'New' } },
            { id: ids[1], base: { school: 'Ignored' } },   // already has one
        ]);
        expect(changed).toBe(1);
    });

    /**
     * The bug this function exists for. Seeding through the per-player calls
     * rewrote the whole collection once per player — 257 rows became up to 514
     * full-collection writes on every page load, and crashed the renderer.
     */
    it('writes the collection once for the whole batch, not once per player', async () => {
        const roster = Array.from({ length: 60 }, (_, i) => ({ name: `Player ${i}`, position: 'WR' }));
        const ids = await freshRegistry(roster);

        // Counted at the ADAPTER, not at localStorage. What matters is how
        // many times the collection is handed to the store, which is the same
        // question whichever store that is — and the suite does not run on
        // localStorage any more (see vitest.config.js).
        let writes = 0;
        const { adapter } = repository;
        const realSet = adapter.set?.bind(adapter);
        const realCommit = adapter.commit?.bind(adapter);
        if (realSet) adapter.set = (c, id, doc) => { if (c === PLAYERS) writes += 1; return realSet(c, id, doc); };
        if (realCommit) adapter.commit = (c, changes) => { if (c === PLAYERS) writes += 1; return realCommit(c, changes); };

        fillMany(ids.map((id, i) => ({ id, base: { school: `School ${i}` } })));
        if (realSet) adapter.set = realSet;
        if (realCommit) adapter.commit = realCommit;

        expect(writes).toBe(1);
    });
});

describe('a correction on a page that has not heard of another change', () => {
    it('writes only what it changed: the other change stays', async () => {
        const [id] = await freshRegistry([{ name: 'Fernando Mendoza', position: 'QB', school: 'Indiana' }]);
        setFacts(id, { team: 'LV' });
        // Another person moves him; this page is not told.
        const stored = (await repository.adapter.load(PLAYERS))[id];
        await repository.adapter.set(PLAYERS, id, { ...stored, t: 'KC' });

        rename(id, { school: 'Ohio State' });
        expect((await repository.adapter.load(PLAYERS))[id]).toMatchObject({ s: 'Ohio State', t: 'KC' });

        setHidden(id, true);
        expect((await repository.adapter.load(PLAYERS))[id]).toMatchObject({ h: true, t: 'KC' });
        setHidden(id, false);
        expect(byId(id).hidden).toBeFalsy();
    });
});
