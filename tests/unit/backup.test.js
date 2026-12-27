import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { device } from '../../src/data/device';
import { repository } from '../../src/data/repository';
import { backupState, noteBackup, noteImported, notNow, watchBackups } from '../../src/utils/backup';
import { exportSession, importSession, leftOut } from '../../src/utils/appSession';
import { setCurrentUser } from '../../src/utils/permissions';

/** The reminder says only that there is work a file does not hold; an import takes only what is one's own. */
const DAY = 86_400_000;
const START = Date.parse('2026-12-20T10:00:00Z');
const at = days => { vi.setSystemTime(START + days * DAY); };
const due = () => backupState().due;

beforeAll(() => watchBackups());
beforeEach(() => { globalThis.resetStorage(); vi.useFakeTimers({ toFake: ['Date'] }); at(0); });
afterAll(() => vi.useRealTimers());

describe('the backup reminder', () => {
    it('is not there for somebody who changed nothing, and comes a day after a change', async () => {
        at(30);
        expect(due()).toBeNull();
        await device.put('mine:firebase', 'boards', 'b1', { l: 'Mine' });
        at(30.5);
        expect(due()).toBeNull();
        at(31.1);
        expect(due()).toBe(START + 30 * DAY);
    });

    it('goes with a download and with an import', async () => {
        await device.put('draft', 's_2026', '', { on: true });
        at(2);
        noteBackup();
        expect(due()).toBeNull();
        expect(backupState().at).toBe(START + 2 * DAY);
        await device.put('local', 'boards', 'b1', {});
        noteImported();
        at(9);
        expect(due()).toBeNull();
    });

    it('stays away a week after "Not now", and then until something new is changed', async () => {
        await device.put('mine:csv', 'boards', 'b1', {});
        at(2);
        notNow();
        expect(due()).toBeNull();
        at(30);
        expect(due()).toBeNull();
        await device.put('mine:csv', 'boards', 'b2', {});
        at(31.5);
        expect(due()).toBe(START);
    });

    it('is answered by a download also for writes still unsent, which the file holds', async () => {
        await device.put('queue:layered(firebase)', 'boards', 'b1', { collection: 'boards', id: 'b1' });
        at(2);
        noteBackup();
        expect(due()).toBeNull();
        at(9);
        expect(due()).toBeNull();
    });

    it('counts unsent writes only while they are unsent', async () => {
        await device.put('queue:layered(firebase)', 'boards', 'b1', { collection: 'boards', id: 'b1' });
        at(2);
        expect(due()).not.toBeNull();
        await device.remove('queue:layered(firebase)', 'boards', 'b1');
        expect(due()).toBeNull();
    });
});

describe('a file from another browser', () => {
    let who = 'me', expert = false, real;
    beforeAll(() => {
        real = { identity: repository.adapter.identity, isExpert: repository.adapter.isExpert, name: repository.adapter.name };
        repository.adapter.name = 'layered(firebase)';
        repository.adapter.identity = () => who;
        repository.adapter.isExpert = () => expert;
    });
    afterAll(() => Object.assign(repository.adapter, real));
    beforeEach(() => { who = 'me'; expert = false; });

    const theirs = async (isExpert = false) => {
        who = 'them';
        expert = isExpert;
        await device.put('mine:firebase', 'authors', 'them', { n: 'Them' });
        await device.put('mine:firebase', 'boards', 'b1', { l: 'Theirs', a: 'them', o: 'them' });
        await device.put('mine:firebase', 'seasons/s/charts/rosterState/scopes/them/rows', 'QB', { l: 'QB' });
        await device.put('queue:layered(firebase)', 'boards', 'b9', { collection: 'boards', id: 'b9', doc: {} });
        await device.put('draft', 's', '', { on: true });
        const file = exportSession();
        globalThis.resetStorage();
        who = 'me';
        expert = false;
        return file;
    };
    const holds = area => device.records().filter(r => r.key[0] === area);

    it('is filed under the visitor who imports it, without its unsent writes', async () => {
        const file = await theirs();
        await importSession(file);
        expect(device.get('mine:firebase', 'authors', 'me')).toEqual({ n: 'Them' });
        expect(device.get('mine:firebase', 'boards', 'b1')).toEqual({ l: 'Theirs', a: 'me', o: 'me' });
        expect(device.get('mine:firebase', 'seasons/s/charts/rosterState/scopes/me/rows', 'QB')).toEqual({ l: 'QB' });
        expect(holds('queue:layered(firebase)')).toEqual([]);
    });

    it('brings an expert neither work nor unsent writes, and leaves what they hold', async () => {
        const file = await theirs();
        expert = true;
        await device.put('mine:firebase', 'boards', 'held', { l: 'Kept' });
        await device.put('queue:layered(firebase)', 'boards', 'unsent', { collection: 'boards', id: 'unsent', doc: {} });

        expect(leftOut(file)).toMatch(/not taken/);
        await importSession(file);

        expect(holds('mine:firebase').map(r => r.key[2])).toEqual(['held']);
        expect(holds('queue:layered(firebase)').map(r => r.key[2])).toEqual(['unsent']);
        expect(device.get('draft', 's', '')).toEqual({ on: true });
    });

    it.each([['says whose it is', f => f], ['is from before that', f => { const p = JSON.parse(f); delete p.owner; return JSON.stringify(p); }]])(
        'brings an expert everything where it is their own and %s', async (_, asIs) => {
            const file = asIs(await theirs(true));
            who = 'them';
            expert = true;
            expect(leftOut(file)).toBeNull();
            await importSession(file);
            expect(holds('mine:firebase')).toHaveLength(3);
            expect(holds('queue:layered(firebase)')).toHaveLength(1);
        });

    it('is refused, changing nothing, while access is not checked or nobody is named yet', async () => {
        const file = await theirs();
        await device.put('mine:firebase', 'boards', 'held', { l: 'Kept' });
        setCurrentUser({ id: 'me', unconfirmed: true });
        await expect(importSession(file)).rejects.toThrow(/Nothing was changed/);
        setCurrentUser(null);
        who = null;
        await expect(importSession(file)).rejects.toThrow(/Nothing was changed/);
        expect(holds('mine:firebase').map(r => r.key[2])).toEqual(['held']);
    });

    it('is refused where it is from another build, changing nothing', async () => {
        await device.put('mine:firebase', 'boards', 'held', { l: 'Kept' });
        for (const data of [{ db_players: '{}' }, { db_own_csv_v1: '{"mine":{}}' }]) {
            await expect(importSession(JSON.stringify({ format: 'draftboard-session', version: 1, data })))
                .rejects.toThrow(/another version/);
        }
        expect(holds('mine:firebase')).toHaveLength(1);
    });

    it('finds an old expert file\x27s identity in its unsent writes', async () => {
        const file = JSON.stringify({ format: 'draftboard-session', version: 1, data: {
            pending_writes_v1: JSON.stringify([{ collection: 'seasons/s/charts/rosterState/scopes/me/rows', id: 'QB', doc: {} }]),
        } });
        expert = true;
        await importSession(file);
        expect(holds('queue:layered(firebase)')).toHaveLength(1);
    });
});
