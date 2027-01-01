import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { repository } from '../../src/data/repository';
import { device } from '../../src/data/device';
import { restorePlan } from '../../src/utils/restore';
import { backupFile } from '../../src/utils/backupFile';
import { readOwnDraft, writeOwnDraft } from '../../src/data/ownDraft';

// Node has no IndexedDB; the saved copy of earlier exports is a second one.
const saved = vi.hoisted(() => ({ copy: null }));
vi.mock('../../src/data/backupCopy', () => ({
    backupCopy: { read: async () => saved.copy, write: async (doc) => { saved.copy = structuredClone(doc); }, clear: async () => { saved.copy = null; } },
}));

let real;
beforeAll(() => {
    real = { isExpert: repository.adapter.isExpert, commit: repository.adapter.commit };
    repository.adapter.isExpert = () => true;
});
afterAll(() => Object.assign(repository.adapter, real));

const me = () => repository.identity();
beforeEach(async () => {
    globalThis.resetStorage();
    saved.copy = null;
    repository.adapter.readFailed = undefined;
    repository.discardRefused();
    repository.invalidate();
    await repository.set('authors', me(), { n: 'Me', e: 'a@x' });
    await repository.set('admins', 'a@x', { addedBy: 'x' });
});

const file = (data, more = {}) => ({ format: 'draftboard-session', version: 2, exportedAt: '2026-01-01T00:00:00.000Z', owner: { id: me() }, data,
    read: Object.fromEntries(Object.keys(data).map(path => [path, '2026-01-01T00:00:00.000Z'])), ...more });
const places = async parsed => Object.fromEntries((await restorePlan(parsed)).map(p => [p.key, p]));

/** An unsent write as a file lists it: a whole record, or a change of fields. */
const unsent = (collection, id, doc, more = {}) => ({ collection, id, doc, op: 'set', ...more });
const changed = (collection, id, doc, more = {}) => unsent(collection, id, doc, { merge: true, ...more });

describe('what a restore offers', () => {
    it('offers nothing of a collection the database could not be read for', async () => {
        repository.adapter.readFailed = path => path === 'players';
        const offered = await places(file({ players: { p_1: { n: 'One' } } }));
        expect(offered['players:missing']).toMatchObject({ on: false, blocked: 'could not be read from the database' });
    });

    it('ticks what is missing and not what is there otherwise, and keeps a player in his later seasons', async () => {
        await repository.set('players', 'p_1', { n: 'Now', z: ['s_2'], i: ['s_2'] });
        const offered = await places(file({ players: { p_1: { n: 'Then', z: ['s_1'] }, p_2: { n: 'Two' } } }));

        expect([offered['players:missing'].count, offered['players:missing'].on]).toEqual([1, true]);
        expect([offered['players:different'].count, offered['players:different'].on]).toEqual([1, false]);
        await offered['players:different'].apply();
        expect(repository.get('players', 'p_1')).toEqual({ n: 'Then', z: ['s_2', 's_1'], i: ['s_2'] });
    });

    it('finds what is still stored under something deleted, and does not call it missing', async () => {
        // The player is gone; what was written about him is not.
        await repository.set('evaluations/p_1/remarks', me(), { s_1: { s: [{ t: 'new' }] } });
        repository.invalidate();
        const offered = await places(file({
            players: { p_1: { n: 'One' } },
            'evaluations/p_1/remarks': { [me()]: { s_1: { s: [{ t: 'old' }] } } },
        }));
        expect(offered['remarks:missing']).toBeUndefined();
        expect(offered['remarks:different']).toMatchObject({ count: 1, on: false });
    });

    it('lists each own draft and the view settings apart, ticked where the browser has none', async () => {
        const parsed = file({}, { drafts: { s_1: { on: true } }, settings: { session_team_v1: 'KC' } });
        // A browser that has opened the app has view settings already; that says nothing about drafts.
        localStorage.setItem('session_team_v1', 'LV');
        const offered = await places(parsed);
        expect(offered['draft:s_1:missing']).toMatchObject({ on: true, count: 1 });
        expect(offered['browser:different']).toMatchObject({ on: false, count: 1 });

        await device.put('draft', 's_2', '', { on: true });
        await offered['draft:s_1:missing'].apply();
        expect(readOwnDraft('s_1')).toMatchObject({ on: true });
        expect(device.get('draft', 's_2', ''), 'another season\x27s draft is left alone').toEqual({ on: true });
        expect(localStorage.getItem('session_team_v1')).toBe('LV');
        await offered['browser:different'].apply();
        expect(localStorage.getItem('session_team_v1')).toBe('KC');
        expect(readOwnDraft('s_1')).toMatchObject({ on: true });

        await writeOwnDraft('s_1', { on: false });
        expect((await places(parsed))['draft:s_1:different']).toMatchObject({ on: false });
        expect(await places({ ...parsed, owner: { id: 'somebody' } })).toEqual({});
    });

    const myChart = () => ({ [`seasons/s_1/charts/rosterState/scopes/${me()}/rows`]: { 'O-QB-0': { l: 'QB' } } });

    it('does not restore a chart where it cannot read who may see it', async () => {
        repository.adapter.readFailed = path => path === 'seasons/s_1/chart_access';
        const offered = await places(file(myChart()));
        expect(offered[`s_1/rosterState/${me()}:missing`]).toMatchObject({ on: false, blocked: 'could not be read from the database' });
    });

    it('says who will see a chart the file is silent about, and does not tick it', async () => {
        const offered = await places(file(myChart()));
        expect(offered[`s_1/rosterState/${me()}:missing`]).toMatchObject({ on: false, label: 'Your roster s_1, visible to experts' });
    });

    it('forgets a board it could not create', async () => {
        repository.adapter.commit = async (path, ...rest) => {
            if (path === 'boards') throw Object.assign(new Error('no'), { code: 'permission-denied' });
            return real.commit.call(repository.adapter, path, ...rest);
        };
        const offered = await places(file({ boards: { b_1: { g: 'dan', l: 'Dan', a: 'a_dan', o: null, s: 's_1' } } }));
        await expect(offered['boards/b_1/entries:missing'].apply()).rejects.toThrow(/did not take it/);
        expect(JSON.parse(localStorage.getItem('restore_held_v1'))).toEqual([]);
        repository.adapter.commit = real.commit;
    });
});

/** A project with a 2026 season the show is in, the shared board, and its class. */
async function project({ admin = true } = {}) {
    if (!admin) await repository.remove('admins', 'a@x');
    await repository.set('seasons', 's_1', { y: 2026, t: 'open' });
    await repository.set('settings', 'show', { s: 's_1' });
}
const SHARED = { g: 'consensus', l: 'Consensus', a: null, o: null, s: 's_1' };
const DANS = { g: 'dan', l: 'Dan', a: 'a_dan', o: null, s: 's_1' };
const everything = () => ({
    authors: { a_dan: { n: 'Dan' } },
    boards: { b_c: SHARED, b_dan: DANS },
    'boards/b_c/entries': { p_1: { r: 1 } },
    'boards/b_dan/entries': { p_1: { r: 2 }, p_2: { r: 3 } },
});
const role = () => repository.get('maintainers', 's_1_consensus')?.o ?? null;

describe('a restore by an admin', () => {
    it('offers a changed shared ranking unticked, and brings a board that is gone back held by nobody', async () => {
        await project();
        await repository.set('boards', 'b_c', SHARED);
        await repository.set('boards/b_c/entries', 'p_1', { r: 7 });
        const offered = await places(file(everything()));

        expect(offered['boards/b_c/entries:different']).toMatchObject({ on: false, count: 1 });
        expect(offered['boards/b_dan/entries:missing']).toMatchObject({ on: true, label: "Dan's board 2026" });
        await offered['boards/b_dan/entries:missing'].apply();
        await offered['boards/b_c/entries:different'].apply();
        expect(repository.get('boards', 'b_dan')).toMatchObject({ a: 'a_dan', o: null, l: 'Dan' });
        expect(Object.keys(repository.docs('boards/b_dan/entries')).sort()).toEqual(['p_1', 'p_2']);
        expect(repository.get('boards/b_c/entries', 'p_1').r).toBe(1);
        expect(role(), 'the publishing role is given back').toBeNull();
    });

    it.each([['where an earlier restore broke off', true, null], ['not one they claimed', false, 'me']])(
        'lets a board they hold go %s', async (_, noted, holder) => {
            await project();
            await repository.set('boards', 'b_dan', { ...DANS, o: me() });
            if (noted) localStorage.setItem('restore_held_v1', JSON.stringify(['b_dan']));
            await (await places(file(everything())))['boards/b_dan/entries:missing'].apply();
            expect(Object.keys(repository.docs('boards/b_dan/entries'))).toHaveLength(2);
            expect(repository.get('boards', 'b_dan').o).toBe(holder === 'me' ? me() : null);
        });

    it('fills a project that has lost its season, boards, players and official chart', async () => {
        const lost = {
            ...everything(),
            seasons: { s_1: { y: 2026, t: 'open' } },
            settings: { show: { s: 's_1' } },
            players: { p_1: { n: 'One' }, p_2: { n: 'Two' } },
            'seasons/s_1/charts/rosterState/scopes/official/rows': { 'O-QB-0': { order: 0, l: 'QB' } },
        };
        const offered = await restorePlan(file(lost));
        expect(offered.filter(p => !p.on)).toEqual([]);
        const { restorePlaces } = await import('../../src/utils/restore');
        expect((await restorePlaces(offered)).failed).toEqual([]);
        for (const path of ['seasons', 'players', 'boards/b_c/entries', 'boards/b_dan/entries', 'seasons/s_1/charts/rosterState/scopes/official/rows']) {
            expect(Object.keys(repository.docs(path) ?? {}).sort(), path).toEqual(Object.keys(lost[path]).sort());
        }
        expect([repository.get('boards', 'b_c').o ?? null, repository.get('boards', 'b_dan').a]).toEqual([null, 'a_dan']);
    });
});

describe('players with a pick in the show\x27s year', () => {
    const picked = { players: { p_9: { n: 'Nine', y: 2026, k: 5 } } };
    const somebodyLeads = () => repository.set('draft_state', 's_1', { o: 'somebody' });

    it('are restored in the draft lead, which is given back', async () => {
        await project();
        await (await places(file(picked)))['players:missing'].apply();
        expect(repository.get('draft_state', 's_1')).toMatchObject({ o: null });
        expect(repository.get('players', 'p_9').k).toBe(5);
    });

    it('wait for the lead somebody else holds, and others do not', async () => {
        await project();
        await somebodyLeads();
        await expect((await places(file(picked)))['players:missing'].apply()).rejects.toThrow(/somebody else leads the draft/);
        await (await places(file({ players: { p_8: { n: 'Eight' } } })))['players:missing'].apply();
        expect(repository.get('players', 'p_8').n).toBe('Eight');
        expect(repository.get('draft_state', 's_1').o).toBe('somebody');
    });
});

describe('a restore by an expert', () => {
    it('offers nothing that is not theirs', async () => {
        await project({ admin: false });
        await repository.set('boards', 'b_c', SHARED);
        await repository.set('boards/b_c/entries', 'p_1', { r: 7 });
        expect(Object.keys(await places(file(everything()))).filter(k => k.startsWith('boards'))).toEqual([]);
    });

    it('brings a private chart back private, and says so', async () => {
        await project({ admin: false });
        const rows = `seasons/s_1/charts/rosterState/scopes/${me()}/rows`;
        const offered = await places(file({
            [rows]: { 'O-QB-0': { order: 0, l: 'QB' } },
            'seasons/s_1/chart_access': { [`rosterState_${me()}`]: { v: 'private', o: me() } },
        }));
        const chart = offered[`s_1/rosterState/${me()}:missing`];
        expect(chart).toMatchObject({ on: true, label: 'Your roster 2026, private' });
        await chart.apply();
        expect(repository.get('seasons/s_1/chart_access', `rosterState_${me()}`).v).toBe('private');
        expect(repository.get(rows, 'O-QB-0').l).toBe('QB');
    });
});

describe('a season only the file has', () => {
    const parsed = () => file({
        seasons: { s_9: { y: 2029 } },
        boards: { b_m: { g: 'mine', l: 'Mine', a: me(), o: me(), s: 's_9' } },
        'boards/b_m/entries': { p_1: { r: 2 } },
        [`seasons/s_9/charts/rosterState/scopes/${me()}/rows`]: { 'O-QB-0': { l: 'QB' } },
    });

    it('takes nothing of it from somebody who is no admin, and says an admin restores it first', async () => {
        const { restorePlaces } = await import('../../src/utils/restore');
        await repository.set('admins', 'a@x', null);
        const offered = Object.values(await places(parsed()));
        expect(offered.map(p => p.blocked)).toEqual(offered.map(() => '2029 is not in the database: an admin restores it first'));
        expect(offered.length).toBe(2);
        expect(await restorePlaces(offered)).toEqual({ done: [], failed: [], unanswered: [] });
        expect(repository.get('boards', 'b_m')).toBeNull();
    });

    it('is nothing to an admin, who restores the season with it', async () => {
        const offered = await places(parsed());
        expect([offered['boards/b_m/entries:missing'].blocked, offered[`s_9/rosterState/${me()}:missing`].blocked]).toEqual([undefined, undefined]);
    });
});

describe('a chart nobody has said who may see', () => {
    it.each([['an old app\x27s file', { oldLocal: true }, true], ['any other file', {}, false]])('is ticked or not for %s', async (_, more, on) => {
        await repository.set('seasons', 's_1', { y: 2026 });
        const path = `seasons/s_1/charts/rosterState/scopes/${me()}/rows`;
        const offered = await places(file({ seasons: { s_1: { y: 2026 } }, [path]: { 'O-QB-0': { l: 'QB' } } }, more));
        expect(offered[`s_1/rosterState/${me()}:missing`]).toMatchObject({ on });
    });
});

describe('what only an admin restores', () => {
    const emptied = () => file({
        seasons: { s_1: { y: 2026 } },
        'seasons/s_1/prospect_hidden': { p_1: { at: 1 } },
        'seasons/s_1/setup': { cast: { used: ['p_1'], pool: [] } },
        'seasons/s_1/stages': { prospects_v1: { value: { version: 1 } } },
        email2author: { 'b@x': { invitedBy: 'a@x', invitedAt: 'then' } },
        admins: { 'b@x': { addedBy: 'a@x', addedAt: 'then' } },
    });
    const KINDS = ['seasons/s_1/prospect_hidden', 'seasons/s_1/setup', 'seasons/s_1/stages', 'email2author/b@x', 'admins/b@x'];

    it('gets everything back into a project that lost it, people only by their own tick', async () => {
        const offered = await places(emptied());
        expect(KINDS.map(k => [k, offered[`${k}:missing`]?.on])).toEqual([
            [KINDS[0], true], [KINDS[1], true], [KINDS[2], true], [KINDS[3], false], [KINDS[4], false],
        ]);
        for (const key of ['seasons', ...KINDS]) await offered[`${key}:missing`].apply();
        expect(repository.get('seasons/s_1/prospect_hidden', 'p_1')).toEqual({ at: 1 });
        expect(repository.get('seasons/s_1/setup', 'cast')).toEqual({ used: ['p_1'], pool: [] });
        expect(repository.get('seasons/s_1/stages', 'prospects_v1')).toEqual({ value: { version: 1 } });
        expect(repository.get('email2author', 'b@x')).toBeTruthy();
        expect(repository.get('admins', 'b@x')).toBeTruthy();
        expect(Object.keys(await places(emptied())).filter(k => k.endsWith(':missing'))).toEqual([]);
    });

    it('does not tick a removal in a season that is still there', async () => {
        await repository.set('seasons', 's_1', { y: 2026 });
        expect((await places(emptied()))['seasons/s_1/prospect_hidden:missing'].on).toBe(false);
    });

    it('offers none of it to an expert who is no admin', async () => {
        await repository.set('admins', 'a@x', null);
        const offered = Object.keys(await places(emptied()));
        expect(offered.filter(k => KINDS.some(kind => k.startsWith(kind)))).toEqual([]);
    });
});

describe('a file of the old app, restored a second time', () => {
    it('offers what differs, on their board and on the shared one, unticked', async () => {
        await project();
        await repository.set('boards', 'b_c', SHARED);
        await repository.set('boards/b_c/entries', 'p_1', { r: 7 });
        await repository.set('boards', 'b_m', { g: 'mine', l: 'Mine', a: me(), o: me(), s: 's_1' });
        await repository.set('boards/b_m/entries', 'p_1', { r: 6 });
        const offered = await places(file({
            boards: { b_c: SHARED, b_m: { g: 'mine', l: 'Mine', a: me(), o: me(), s: 's_1' } },
            'boards/b_c/entries': { p_1: { r: 1 } },
            'boards/b_m/entries': { p_1: { r: 2 } },
        }, { oldLocal: true }));

        expect(offered['boards/b_m/entries:different']).toMatchObject({ on: false, count: 1 });
        expect(offered['boards/b_m/entries:missing']).toBeUndefined();
        expect(offered['boards/b_c/entries:different']).toMatchObject({ on: false, label: 'Your changes to the shared board 2026 from the old app' });
    });

    it('lays a remark from the old app beside one written since, not over it', async () => {
        const { oldAsBackup } = await import('../../src/utils/oldBackup');
        await project();
        await repository.set('players', 'p_1', { n: 'Fernando Mendoza', p: 'QB', s: 'Indiana', y: 2026 });
        // A file written first: what it read is saved, and the remark below is newer than that.
        const { backupFile } = await import('../../src/utils/backupFile');
        await backupFile();
        repository.invalidate();
        await repository.set('evaluations/p_1/remarks', me(), { s_1: { s: [{ t: 'Said since', a: 2 }] } });
        const old = {
            db_seasons: { s_old: { y: 2026 } },
            db_players: { p_old: { n: 'Fernando Mendoza', p: 'QB', s: 'Indiana', y: 2026 } },
            db_boards: { b_old: { g: 'consensus', l: 'Consensus', a: null, s: 's_old' } },
            'db_evaluations/p_old/remarks': { b_old: { s_old: { s: [{ t: 'Said in the old app', a: 1 }] } } },
        };
        const backup = await oldAsBackup({ data: Object.fromEntries(Object.entries(old).map(([k, v]) => [k, JSON.stringify(v)])) });
        const offered = await places(backup);

        expect(offered['remarks:different']).toMatchObject({ on: false, count: 1 });
        await offered['remarks:different'].apply();
        expect(repository.get('evaluations/p_1/remarks', me()).s_1.s.map(r => r.t).sort()).toEqual(['Said in the old app', 'Said since']);
    });

    it('puts a player they typed into a class there, once the line is restored', async () => {
        const { oldAsBackup } = await import('../../src/utils/oldBackup');
        await project();
        await repository.set('players', 'p_1', { n: 'Fernando Mendoza', p: 'QB', s: 'Indiana', y: 2026 });
        const old = {
            db_seasons: { s_old: { y: 2026 } },
            'db_seasons/s_old/stages': { prospects_v1: { value: { version: 1, edits: [], hidden: [],
                players: [{ name: 'Fernando Mendoza', position: 'QB', school: 'Indiana', addedBy: null, createdAt: 'then' }] } } },
        };
        const offered = await places(await oldAsBackup({ data: Object.fromEntries(Object.entries(old).map(([k, v]) => [k, JSON.stringify(v)])) }));
        expect(offered['added:missing']).toMatchObject({ on: true, count: 1 });
        await offered['added:missing'].apply();
        expect(repository.get('players', 'p_1').i).toContain('s_1');
    });

    it('offers removals and corrections unticked, and says which would make two alike', async () => {
        const { restorePlaces } = await import('../../src/utils/restore');
        await project();
        await repository.set('players', 'p_1', { n: 'Fernando Mendoza', p: 'QB', s: 'Indiana', y: 2026, i: ['s_1'] });
        await repository.set('players', 'p_2', { n: 'Fernando Mendosa', p: 'QB', s: 'Indiana', y: 2026 });
        const offered = await places(file({}, {
            oldLocal: true,
            removed: { s_1: [{ id: 'p_1', name: 'Fernando Mendoza' }] },
            corrections: [{ id: 'p_2', name: 'Fernando Mendosa', changes: { name: 'Fernando Mendoza' }, was: { name: 'Fernando Mendosa' } }],
        }));
        expect(offered['removed:s_1:different']).toMatchObject({ on: false, count: 1 });
        expect(offered['corrections:different']).toMatchObject({ on: false, count: 1 });
        expect(offered['corrections:different'].details).toEqual(['Fernando Mendosa: name Fernando Mendosa to Fernando Mendoza']);
        expect(offered['removed:s_1:different'].details).toEqual(['Fernando Mendoza']);
        const out = await restorePlaces([offered['corrections:different'], offered['removed:s_1:different']]);
        expect(out.failed.join()).toMatch(/Fernando Mendosa.*alike/);
        expect(repository.get('players', 'p_2').n).toBe('Fernando Mendosa');
        expect(repository.get('seasons/s_1/prospect_hidden', 'p_1')).toBeTruthy();
        expect(repository.get('players', 'p_1').i).toEqual([]);
    });

    it('asks after a twin only when name, position or school changes', async () => {
        const { correctPlayers } = await import('../../src/utils/oldBackup');
        await project();
        const twin = { n: 'Fernando Mendoza', p: 'QB', s: 'Indiana', y: 2026 };
        await repository.set('players', 'p_1', twin);
        await repository.set('players', 'p_2', twin);
        expect(await correctPlayers([{ id: 'p_1', name: twin.n, changes: { athleticMatrixTotal: 9 } }])).toEqual([]);
        expect(repository.get('players', 'p_1').m).toBe(9);
    });

    it('does the same for a visitor, in their own lists and not on the player', async () => {
        const { importSession } = await import('../../src/utils/appSession');
        await project();
        await repository.set('players', 'p_1', { n: 'Fernando Mendoza', p: 'QB', s: 'Indiana', y: 2026 });
        const data = {
            db_seasons: JSON.stringify({ s_old: { y: 2026 } }),
            'db_seasons/s_old/stages': JSON.stringify({ prospects_v1: { value: { version: 1, edits: [], hidden: [],
                players: [{ name: 'Fernando Mendoza', position: 'QB', school: 'Indiana', addedBy: null, createdAt: 'then' }] } } }),
        };
        repository.adapter.isExpert = () => false;
        try {
            await importSession(JSON.stringify({ format: 'draftboard-session', version: 1, data }));
            expect(repository.get('seasons/s_1/setup', 'cast')).toMatchObject({ pool: ['p_1'] });
            expect(repository.get('players', 'p_1').i).toBeUndefined();
        } finally {
            repository.adapter.isExpert = () => true;
        }
    });
});

describe('unsent changes in one\'s own file', () => {

    it('are offered as changes to what the database holds now, field by field', async () => {
        await repository.set('players', 'p_1', { n: 'One', t: 'LV' });
        const offered = await places(file(
            { players: { p_1: { n: 'One', t: 'KC', s: 'Old' } } },
            { unsent: [unsent('players', 'p_1', { s: 'Ohio State' }, { merge: true, refused: true })] },
        ));
        expect(offered['players:different'].count).toBe(1);
        await offered['players:different'].apply();
        expect(repository.get('players', 'p_1')).toMatchObject({ n: 'One', t: 'LV', s: 'Ohio State' });
    });

    it('bring back what was never stored', async () => {
        const offered = await places(file({}, { unsent: [unsent('evaluations/p_1/remarks', me(), { s_1: { s: [{ t: 'refused' }] } }, { refused: true })] }));
        expect(offered['remarks:missing'].count).toBe(1);
        await offered['remarks:missing'].apply();
        expect(repository.get('evaluations/p_1/remarks', me())).toEqual({ s_1: { s: [{ t: 'refused' }] } });
    });

    it('do not write a whole shared record over one the database holds', async () => {
        await repository.set('players', 'p_1', { n: 'Now' });
        const offered = await places(file({ players: { p_1: { n: 'Then' } } }, { unsent: [unsent('players', 'p_1', { n: 'Then' })] }));
        expect(offered['players:different']).toBeUndefined();
    });

    it('are not taken from somebody else\'s file', async () => {
        const offered = await places(file({}, { owner: { id: 'them' }, unsent: [unsent('evaluations/p_1/remarks', me(), { s_1: {} })] }));
        expect(offered['remarks:missing']).toBeUndefined();
    });
});

describe('one\'s own unsent changes, for an expert who is no admin', () => {
    beforeEach(async () => { await repository.remove('admins', 'a@x'); });

    it('are offered for players and settings, and nothing else of the file', async () => {
        await repository.set('players', 'p_1', { n: 'One', t: 'LV' });
        await repository.set('players', 'p_2', { n: 'Two' });
        await repository.set('settings', 'app', { session_team_v1: 'KC', position_value_v1: 'now' });
        const offered = await places(file(
            { players: { p_1: { n: 'One' }, p_2: { n: 'Older' } } },
            { unsent: [changed('players', 'p_1', { s: 'Ohio State' }), changed('settings', 'app', { athletic_matrix_url: '3', session_team_v1: 'LV' }),
                changed('settings', 'show', { s: 's_9' })] },
        ));
        expect(offered['players:different'].count).toBe(1);
        await offered['players:different'].apply();
        expect(repository.get('players', 'p_1')).toMatchObject({ s: 'Ohio State', t: 'LV' });
        expect(repository.get('players', 'p_2')).toEqual({ n: 'Two' });
        await offered['settings:different'].apply();
        expect(repository.get('settings', 'app')).toMatchObject({ session_team_v1: 'KC', position_value_v1: 'now' });
        expect(repository.get('settings', 'show')).toBeNull();
    });

    it('do not take a pick number somebody else holds', async () => {
        await repository.set('players', 'p_1', { n: 'One' });
        await repository.set('players', 'p_2', { n: 'Two', y: 2026, k: 12 });
        const offered = await places(file({}, { unsent: [changed('players', 'p_1', { y: 2026, k: 12 })] }));
        expect(offered['players:different']).toBeUndefined();
        expect(offered['pick:p_1:different']).toMatchObject({ blocked: 'pick 12 is taken', on: false });
    });

    it('are written one by one, so that one refused does not take the others down', async () => {
        await repository.set('players', 'p_1', { n: 'One' });
        await repository.set('players', 'p_2', { n: 'Two' });
        const offered = await places(file({}, { unsent: [changed('players', 'p_1', { s: 'A' }), changed('players', 'p_2', { s: 'B' })] }));
        const commit = repository.adapter.commit;
        repository.adapter.commit = (path, changes, opts) => (changes.some(c => c.id === 'p_1')
            ? Promise.reject(Object.assign(new Error('no'), { code: 'permission-denied' }))
            : commit(path, changes, opts));
        try {
            await expect(offered['players:different'].apply()).rejects.toThrow();
        } finally {
            repository.adapter.commit = commit;
        }
        expect(repository.get('players', 'p_2')).toMatchObject({ s: 'B' });
    });
});

describe('unsent changes, as far as they may be written', () => {

    it('take a swapped pick from one and give it to the other, together', async () => {
        await repository.set('players', 'p_1', { n: 'One', y: 2026, k: 12 });
        await repository.set('players', 'p_2', { n: 'Two' });
        const offered = await places(file({}, { unsent: [changed('players', 'p_2', { y: 2026, k: 12 }), changed('players', 'p_1', { k: null })] }));
        expect(offered['pick:p_2:different']).toBeUndefined();
        expect(offered['players:different'].count).toBe(2);
        await offered['players:different'].apply();
        expect([repository.get('players', 'p_1').k, repository.get('players', 'p_2').k]).toEqual([null, 12]);
    });

    it('write only the fields a restore knows, and of the clock only its value', async () => {
        await repository.set('players', 'p_1', { n: 'One' });
        await repository.set('settings', 'show', { s: 's_1' });
        await repository.set('draft_state', 's_1', { value: { currentPick: 1 }, o: me() });
        const offered = await places(file({}, { unsent: [
            changed('players', 'p_1', { s: 'Ohio', junk: 1 }),
            changed('draft_state', 's_1', { value: { currentPick: 5 }, o: 'somebody' }),
        ] }));
        await offered['players:different'].apply();
        await offered['draft_state:different'].apply();
        expect(repository.get('players', 'p_1')).toEqual({ n: 'One', s: 'Ohio' });
        expect(repository.get('draft_state', 's_1')).toEqual({ value: { currentPick: 5 }, o: me() });
    });

    it('bring an admin\'s own team change back, and offer nobody else a change of the team', async () => {
        const changes = () => ({ unsent: [changed('settings', 'app', { session_team_v1: 'LV' })] });
        await repository.set('settings', 'app', { session_team_v1: 'KC' });
        const admins = await places(file({}, changes()));
        await admins['settings:different'].apply();
        expect(repository.get('settings', 'app').session_team_v1).toBe('LV');

        await repository.set('settings', 'app', { session_team_v1: 'KC' });
        await repository.remove('admins', 'a@x');
        expect((await places(file({}, changes())))['settings:different']).toBeUndefined();
    });
});

describe('unsent changes to what the database has lost', () => {

    it('are laid on the file\'s copy: the player comes back whole', async () => {
        const offered = await places(file(
            { players: { p_1: { n: 'One', p: 'QB', s: 'Old', y: 2026 } } },
            { unsent: [changed('players', 'p_1', { s: 'New' })] },
        ));
        await offered['players:missing'].apply();
        expect(repository.get('players', 'p_1')).toEqual({ n: 'One', p: 'QB', s: 'New', y: 2026 });
    });

    it('are laid on the file\'s copy: the board comes back under its season', async () => {
        await repository.set('seasons', 's_1', { y: 2026, t: 'open' });
        await repository.set('settings', 'show', { s: 's_1' });
        const board = { l: 'Mine', a: me(), o: me(), s: 's_1', v: 'expert' };
        const offered = await places(file({ seasons: { s_1: { y: 2026, t: 'open' } }, boards: { b_1: board } },
            { unsent: [changed('boards', 'b_1', { l: 'Renamed' })] }));
        const line = offered['boards/b_1/entries:missing'];
        expect(line).toMatchObject({ label: 'Renamed\'s board 2026' });
        expect(line.blocked).toBeUndefined();
        await line.apply();
        expect(repository.get('boards', 'b_1')).toMatchObject({ l: 'Renamed', s: 's_1', a: me() });
    });

    it('are all made, where one document has two', async () => {
        await repository.set('players', 'p_1', { n: 'One', p: 'QB' });
        const offered = await places(file({}, { unsent: [
            changed('players', 'p_1', { p: 'WR' }),
            changed('players', 'p_1', { s: 'Refused school', p: 'TE' }, { refused: true }),
        ] }));
        await offered['players:different'].apply();
        // The refused one is the older: the one still waiting counts where both say something.
        expect(repository.get('players', 'p_1')).toEqual({ n: 'One', p: 'WR', s: 'Refused school' });
    });

    it('do not carry the team into a document written anew by somebody who is no admin', async () => {
        await repository.remove('admins', 'a@x');
        const offered = await places(file(
            { settings: { app: { session_team_v1: 'LV', position_value_v1: 'file' } } },
            { unsent: [changed('settings', 'app', { athletic_matrix_url: 'mine' })] },
        ));
        await offered['settings:missing'].apply();
        expect(repository.get('settings', 'app')).toEqual({ position_value_v1: 'file', athletic_matrix_url: 'mine' });
    });
});

describe('an unsent change with no whole record to lie on', () => {

    it('is shown and not made, where neither the database nor the file has the record', async () => {
        const offered = await places(file({}, { unsent: [changed('players', 'p_9', { s: 'New' }), changed('seasons', 's_9', { t: 'scrapped' })] }));
        expect(offered['players:missing']).toBeUndefined();
        expect(offered['seasons:missing']).toBeUndefined();
        expect(offered['part:players/p_9:missing']).toMatchObject({ on: false, blocked: 'the file does not hold the whole player' });
        expect(offered['part:seasons/s_9:missing']).toMatchObject({ blocked: 'the file does not hold the whole season' });
    });

    it('is not made on the part of a record a file holds without having read it', async () => {
        const offered = await places(file({ players: { p_9: { s: 'New' } } },
            { read: {}, unsent: [changed('players', 'p_9', { s: 'New' })] }));
        expect(offered['players:missing']).toBeUndefined();
        expect(offered['part:players/p_9:missing']).toMatchObject({ on: false });
    });

    const twice = () => file(
        { players: { p_1: { n: 'One', y: 2026 }, p_2: { n: 'Two', y: 2026, k: 12 } } },
        { unsent: [changed('players', 'p_1', { y: 2026, k: 12 }, { refused: true })] },
    );

    it('does not give a pick the file gives another: both come back, one number held once', async () => {
        const offered = await places(twice());
        expect(offered['pick:p_1:different']).toMatchObject({ blocked: 'pick 12 is taken' });
        await offered['players:missing'].apply();
        expect(repository.get('players', 'p_1')).toEqual({ n: 'One', y: 2026 });
        expect(repository.get('players', 'p_2').k).toBe(12);
    });

    it('and against a database that has everything, offers only what is refused there too', async () => {
        await repository.set('players', 'p_1', { n: 'One', y: 2026 });
        await repository.set('players', 'p_2', { n: 'Two', y: 2026, k: 12 });
        const offered = await places(twice());
        expect(Object.keys(offered)).toEqual(['pick:p_1:different']);
    });
});

describe('a file saved while a change of fields waits', () => {
    const JOE = { n: 'Joe Doe', p: 'QB', s: 'Old', y: 2026 };
    const copy = docs => ({ who: me(), copy: { players: docs }, at: { players: 1000 } });
    let hung;

    /** Writes that get no answer, as with the database out of reach. */
    const noAnswer = () => {
        let answer;
        const wait = new Promise((resolve) => { answer = resolve; });
        const spy = vi.spyOn(repository.adapter, 'commit').mockReturnValue(wait);
        hung = async () => { answer(); await new Promise(done => setTimeout(done, 0)); spy.mockRestore(); };
    };
    const change = (id, doc) => repository.commit('players', [{ id, doc, merge: true }]);
    const saveHere = async () => JSON.parse(await backupFile({ here: true }));

    beforeEach(() => { hung = null; });
    afterEach(async () => {
        await hung?.();
    });

    it('holds the whole record of the copy with the change on it, and restores it whole', async () => {
        saved.copy = copy({ p_1: JOE });
        noAnswer();
        change('p_1', { s: 'New' });
        const written = await saveHere();
        expect(written.data.players.p_1).toEqual({ ...JOE, s: 'New' });

        await hung();
        repository.invalidate();
        await repository.set('authors', me(), { n: 'Me', e: 'a@x' });
        await repository.set('admins', 'a@x', { addedBy: 'x' });
        await (await places(written))['players:missing'].apply();
        expect(repository.get('players', 'p_1')).toEqual({ ...JOE, s: 'New' });
    });

    it('holds no record where nothing but the change is known, and restore says so', async () => {
        noAnswer();
        change('p_1', { s: 'New' });
        const written = await saveHere();
        expect(written.data.players?.p_1).toBeUndefined();
        expect(written.unsent).toEqual([expect.objectContaining({ id: 'p_1', doc: { s: 'New' } })]);

        await hung();
        repository.invalidate();
        await repository.set('authors', me(), { n: 'Me', e: 'a@x' });
        await repository.set('admins', 'a@x', { addedBy: 'x' });
        const offered = await places(written);
        expect(offered['part:players/p_1:missing']).toMatchObject({ label: 'a player', blocked: 'the file does not hold the whole player' });
    });

    it('is the same after a removal, whether the page had read the players or not', async () => {
        saved.copy = copy({ p_1: JOE, p_2: { n: 'Two' } });
        const spy = vi.spyOn(repository.adapter, 'remove').mockReturnValue(new Promise(() => {}));
        repository.remove('players', 'p_1');
        const unread = (await saveHere()).data.players;
        await repository.ready('players');
        const read = (await saveHere()).data.players;
        spy.mockRestore();
        expect(unread).toEqual({ p_2: { n: 'Two' } });
        expect(read).toEqual(unread);
        await repository.set('players', 'p_1', JOE);
    });

    it('holds the whole record on a page that loaded one season only', async () => {
        // As the app's own adapter: it can narrow, and says what the store said. Here nothing of p_1.
        Object.assign(repository.adapter, { scope: () => {}, published: () => ({}) });
        try {
            saved.copy = copy({ p_1: JOE });
            repository.scope('players', 'u', 's_9');
            await repository.ready('players');
            noAnswer();
            change('p_1', { s: 'New' });
            expect((await saveHere()).data.players.p_1).toEqual({ ...JOE, s: 'New' });
            expect(JSON.parse(await backupFile()).data.players.p_1).toEqual({ ...JOE, s: 'New' });
        } finally {
            await repository.unscope('players');
            delete repository.adapter.scope;
            delete repository.adapter.published;
        }
    });

    it('is no line in a restore for what a restore does not handle, and never an id', async () => {
        const offered = await restorePlan(file({}, { unsent: [
            changed('seasons/s_1/members', 'all', { [me()]: true }),
            changed('author_names', me(), { n: 'New name' }),
            changed('seasons', 's_7', { t: 'open' }),
        ] }));
        expect(offered.filter(p => p.key.startsWith('part:')).map(p => p.label)).toEqual(['a season']);
    });
});
