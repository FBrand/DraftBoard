import { describe, it, expect, beforeEach } from 'vitest';
import { seedApp } from './seedForTests';
import {
    addProspect, savePlayerEdit, deletePlayer,
    restorePlayer, hiddenPlayers, applyProspects, loadProspects,
} from '../../src/utils/prospects';
import { repository } from '../../src/data/repository';


/**
 * Adding, correcting and removing players.
 *
 * Replaces the logic half of `add-prospects.spec.js`: correction following the board entry, and removal
 * sticking ("a player can be removed, and stays removed").
 *
 * The distinction that runs through all of it: a player from a rankings file
 * is not ours to rewrite — the file is re-read on every load — so a correction
 * is stored as an override and a removal as a hide. A player added in the app
 * is ours, and is edited and deleted in place.
 */
const FILE = [
    { name: 'Fernando Mendoza', position: 'QB', school: 'Indiana' },
    { name: 'Arvell Reese', position: 'EDGE', school: 'Ohio State' },
];

beforeEach(async () => {
    globalThis.resetStorage();
    // State lives in the repository now, which keeps its own copy — clearing
    // storage underneath it would leave the previous test's pool in memory.
    repository.invalidate();
    // A prospect belongs to a season, and the store now refuses to file one
    // without it rather than writing to `seasons/_/stages` where nothing will
    // look. These tests used to rely on that fallback; the app never does.
    await seedApp();
});

describe('a player added in the app', () => {
    it('joins the pool the board draws from', () => {
        addProspect({ name: 'Sleeper Guy', position: 'RB', school: 'Toledo' });
        expect(applyProspects(FILE).map(p => p.name)).toContain('Sleeper Guy');
    });

    it('arrives unplaced — he exists, nobody has ranked him', () => {
        addProspect({ name: 'Sleeper Guy', position: 'RB', school: 'Toledo' });
        const added = applyProspects(FILE).find(p => p.name === 'Sleeper Guy');
        expect(added.round ?? null).toBeNull();
    });

    it('is deleted outright, not hidden — he was ours to begin with', () => {
        addProspect({ name: 'Sleeper Guy', position: 'RB', school: 'Toledo' });
        deletePlayer({ name: 'Sleeper Guy', position: 'RB' });

        expect(applyProspects(FILE).map(p => p.name)).not.toContain('Sleeper Guy');
        expect(hiddenPlayers()).toHaveLength(0);
        expect(loadProspects()).toHaveLength(0);
    });
});

describe('a player who came from a rankings file', () => {
    it('is corrected by an override, because the file is re-read every load', () => {
        savePlayerEdit(FILE[0], { school: 'Indiana Hoosiers' });
        const after = applyProspects(FILE).find(p => p.name === 'Fernando Mendoza');
        expect(after.school).toBe('Indiana Hoosiers');
    });

    it('takes a second correction on the same override rather than stacking them', () => {
        savePlayerEdit(FILE[0], { school: 'Wrong' });
        const once = applyProspects(FILE).find(p => p.name === 'Fernando Mendoza');
        savePlayerEdit(once, { school: 'Indiana' });

        const pool = applyProspects(FILE);
        expect(pool.filter(p => p.name === 'Fernando Mendoza')).toHaveLength(1);
        expect(pool.find(p => p.name === 'Fernando Mendoza').school).toBe('Indiana');
    });

    it('is removed by hiding him, and STAYS removed when the file is read again', () => {
        deletePlayer(FILE[1]);

        expect(applyProspects(FILE).map(p => p.name)).not.toContain('Arvell Reese');
        // The file has not changed — this is what "stays removed" means.
        expect(applyProspects(FILE).map(p => p.name)).not.toContain('Arvell Reese');
        expect(hiddenPlayers().map(p => p.name)).toEqual(['Arvell Reese']);
    });

    it('can be brought back, which nothing else can do', () => {
        deletePlayer(FILE[1]);
        expect(restorePlayer({ name: 'Arvell Reese', position: 'EDGE' })).toBe(true);
        expect(applyProspects(FILE).map(p => p.name)).toContain('Arvell Reese');
    });

    it('reports rather than pretends when there is nothing to restore', () => {
        expect(restorePlayer({ name: 'Never Hidden', position: 'QB' })).toBe(false);
    });

    it('is hidden once, however many times you remove him', () => {
        deletePlayer(FILE[1]);
        deletePlayer(FILE[1]);
        expect(hiddenPlayers()).toHaveLength(1);
    });
});

describe('the pool a board actually draws from', () => {
    it('is the file when nothing has been added, corrected or hidden', () => {
        expect(applyProspects(FILE).map(p => p.name)).toEqual(['Fernando Mendoza', 'Arvell Reese']);
    });

    it('survives being handed nothing at all', () => {
        expect(applyProspects(null)).toEqual([]);
    });
});

