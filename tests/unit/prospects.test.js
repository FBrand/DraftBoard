import { describe, it, expect, beforeEach } from 'vitest';
import { seedApp } from './seedForTests';
import {
    addProspect, deletePlayer, restorePlayers, hiddenPlayers, withoutRemoved,
} from '../../src/utils/prospects';
import { openProspects, hiddenPath } from '../../src/data/prospectStore';
import { store } from '../../src/data/appStore';
import { repository } from '../../src/data/repository';
import { byId } from '../../src/utils/playerRegistry';
import { seasonCast } from '../../src/utils/seasonPlayers';
import { viewedSeason } from '../../src/utils/boardRegistry';

/** Adding a player, and taking one out of a season or back in — all by id. */
const sid = () => viewedSeason().id;
const removed = () => Object.keys(store.view(hiddenPath(sid())) ?? {});
const cast = () => seasonCast(sid()).map(p => p.id);

beforeEach(async () => {
    globalThis.resetStorage();
    repository.invalidate();
    await seedApp();
    await openProspects(sid());
});

describe('a player added in the app', () => {
    it('gets a record with the class year and joins the season', () => {
        const id = addProspect({ name: 'Sleeper Guy', position: 'rb', school: 'Toledo' });
        expect(byId(id)).toMatchObject({ name: 'Sleeper Guy', position: 'RB', draftYear: viewedSeason().year });
        expect(cast()).toContain(id);
    });

    it('is another record for another of the same name', () => {
        const [a, b] = ['A', 'B'].map(school => addProspect({ name: 'Same Name', position: 'WR', school }));
        expect(a).not.toBe(b);
        expect(cast()).toEqual(expect.arrayContaining([a, b]));
    });
});

describe('removing a player', () => {
    it('takes him out of this season, filed by id, however often', () => {
        const id = addProspect({ name: 'Gone Tomorrow', position: 'QB', school: 'T' });
        const other = addProspect({ name: 'Gone Tomorrow', position: 'QB', school: 'U' });
        deletePlayer({ id });
        deletePlayer({ id });

        expect(removed()).toEqual([id]);
        expect(hiddenPlayers()).toEqual([id]);
        expect(cast()).not.toContain(id);
        expect(withoutRemoved([{ id }, { id: other }])).toEqual([{ id: other }]);
    });

    it('can be undone', () => {
        const id = addProspect({ name: 'Back Again', position: 'QB', school: 'T' });
        deletePlayer({ id });
        restorePlayers([id]);

        expect(removed()).toEqual([]);
        expect(cast()).toContain(id);
    });

    it('offers nobody for an entry that names no player', () => {
        store.write([{ collection: hiddenPath(sid()), id: 'old_name|QB', doc: { name: 'Old Name' } }]);
        expect(hiddenPlayers()).toEqual([]);
    });
});
