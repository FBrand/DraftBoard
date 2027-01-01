import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { repository } from '../../src/data/repository';
import { device } from '../../src/data/device';
import { backupFile } from '../../src/utils/backupFile';
import { backupCopy } from '../../src/data/backupCopy';
import { backToLive, keepFileData, restorable } from '../../src/data/restored';
import { importSession, leftOut } from '../../src/utils/appSession';
import { readOwnDraft } from '../../src/data/ownDraft';

let who = 'me', expert = false, real;
beforeAll(() => {
    real = { identity: repository.adapter.identity, isExpert: repository.adapter.isExpert, load: repository.adapter.load };
    repository.adapter.identity = () => who;
    repository.adapter.isExpert = () => expert;
});
afterAll(() => Object.assign(repository.adapter, real));
beforeEach(() => {
    globalThis.resetStorage();
    repository.invalidate();
    who = 'me';
    expert = false;
});

const holds = area => Object.fromEntries(device.records(area).map(r => [r.key.slice(1).join(' ').trim(), r.doc]));

/** A file of somebody else's browser: published data, a board of their own, a draft. */
async function theirs() {
    await repository.set('seasons', 's_1', { y: 2026 });
    who = 'them';
    await device.put('mine', 'boards', 'b_theirs', { l: 'Theirs', o: 'them' });
    await device.put('mine', 'boards/b_1/entries', 'p_1', { g: null });
    await device.put('draft', 's_1', '', { on: true });
    localStorage.setItem('session_team_v1', 'KC');
    const file = await backupFile();
    globalThis.resetStorage();
    repository.invalidate();
    who = 'me';
    return file;
}

describe('the backup file', () => {
    it('holds the published data, own changes, drafts and settings, and no backend', async () => {
        const file = JSON.parse(await theirs());
        expect(file.version).toBe(2);
        expect(file.data.seasons).toEqual({ s_1: { y: 2026 } });
        expect(file.own['boards/b_1/entries']).toEqual({ p_1: { g: null } });
        expect(file.drafts).toEqual({ s_1: { on: true } });
        expect(file.settings.session_team_v1).toBe('KC');
        expect(file.missing).toEqual([]);
        expect(JSON.stringify(file)).not.toMatch(/mine:|db_own/);
    });

    it('takes an expert\x27s drafts from the database, and one only this browser has', async () => {
        expert = true;
        await repository.ready('authors/me/drafts');
        await repository.set('authors/me/drafts', 's_1', { on: true, currentPick: 9 });
        await device.put('draft', 's_1', '', { on: true, currentPick: 2 });
        await device.put('draft', 's_2', '', { on: false });
        // Considered for the database already, and since removed there.
        await device.put('draft', 's_3', '', { on: false });
        await device.put('draftTaken', 's_3', 'me', true);

        expect(JSON.parse(await backupFile()).drafts)
            .toEqual({ s_1: { on: true, currentPick: 9 }, s_2: { on: false } });
    });

    it('neither reads nor writes the saved copy while a file\x27s data is shown, and keeps its date', async () => {
        await keepFileData({ seasons: { s_1: { y: 2020 } } }, { at: '2026-01-05T00:00:00.000Z', chosen: true });
        await restorable(repository.adapter).start();
        await repository.set('seasons', 's_1', { y: 2020 });
        const read = vi.spyOn(backupCopy, 'read'), write = vi.spyOn(backupCopy, 'write');
        const file = JSON.parse(await backupFile());
        expect(read).not.toHaveBeenCalled();
        expect(write).not.toHaveBeenCalled();
        expect(file.read.seasons).toBe('2026-01-05T00:00:00.000Z');
        await backToLive();
        read.mockRestore();
        write.mockRestore();
    });

    it('gives a visitor its changes as their own, and leaves its data where the store answers', async () => {
        const file = await theirs();
        await repository.set('seasons', 's_1', { y: 2026 });
        const taken = await importSession(file);

        expect(taken.fromFile).toBeFalsy();
        expect(holds('mine')).toEqual({ 'boards b_theirs': { l: 'Theirs', o: 'me' }, 'boards/b_1/entries p_1': { g: null } });
        expect(holds('draft')).toEqual({ s_1: { on: true } });
        expect(holds('restored')).toEqual({});
        expect(localStorage.getItem('session_team_v1')).toBe('KC');
    });

    it('keeps its data to stand in where the store holds nothing, or where asked', async () => {
        const file = await theirs();
        repository.adapter.load = async () => ({});
        expect((await importSession(file)).fromFile).toBe(true);
        repository.adapter.load = real.load;
        expect(holds('restored')).toEqual({ 'seasons s_1': { y: 2026 } });
        expect(JSON.parse(localStorage.getItem('restored_v1'))).toMatchObject({ chosen: false });

        globalThis.resetStorage();
        await repository.set('seasons', 's_1', { y: 2027 });
        await importSession(file, { useData: true });
        expect(JSON.parse(localStorage.getItem('restored_v1'))).toMatchObject({ chosen: true });
    });

    it('gives an expert their drafts and settings from their own file only, and says so', async () => {
        const file = await theirs();
        expert = true;
        await device.put('draft', 's_1', '', { on: false });
        localStorage.setItem('session_team_v1', 'LV');
        expect(leftOut(file)).toMatch(/nothing is taken from somebody else/);
        await importSession(file);
        expect(holds('draft')).toEqual({ s_1: { on: false } });
        expect(localStorage.getItem('session_team_v1')).toBe('LV');

        who = 'them';
        expect(leftOut(file)).toMatch(/only your drafts and settings/);
        await importSession(file);
        expect(holds('mine')).toEqual({});
        expect(holds('restored')).toEqual({});
        // The expert's draft is the database's now; the browser's copy stays.
        expect(readOwnDraft('s_1')).toMatchObject({ on: true });
        expect(holds('draft')).toEqual({ s_1: { on: false } });
        expect(localStorage.getItem('session_team_v1')).toBe('KC');
    });

    it('is refused whole where a path or a record is not one', async () => {
        const file = JSON.parse(await theirs());
        for (const own of [{ 'boards/b_1': { p: {} } }, { boards: { b_1: 'x' } }, { boards: { __proto__x: {}, constructor: {} } }]) {
            await expect(importSession(JSON.stringify({ ...file, own }))).rejects.toThrow(/damaged/);
        }
        expect(holds('mine')).toEqual({});
    });
});

describe('what only says how the screen was left', () => {
    it('is in no backup file, and a file that has it is taken without it', async () => {
        localStorage.setItem('draft_board_view', 'roster');
        localStorage.setItem('draft_board_focus', 'true');
        localStorage.setItem('session_team_v1', 'KC');
        const file = JSON.parse(await backupFile());
        expect(file.settings).toEqual({ session_team_v1: 'KC' });

        localStorage.setItem('draft_board_view', 'fa');
        await importSession(JSON.stringify({ ...file, settings: { ...file.settings, draft_board_view: 'udfa', draft_board_focus: 'false' } }));
        expect(localStorage.getItem('draft_board_view')).toBe('fa');
        expect(localStorage.getItem('draft_board_focus')).toBe('true');
    });
});

describe('what has not reached the database', () => {
    it('is listed in the file beside the published data', async () => {
        const unsent = vi.spyOn(repository, 'unsent').mockReturnValue([{ collection: 'boards', id: 'b', doc: { l: 'Waiting' }, op: 'set' }]);
        try {
            expect(JSON.parse(await backupFile({ here: true })).unsent).toEqual([{ collection: 'boards', id: 'b', doc: { l: 'Waiting' }, op: 'set' }]);
        } finally {
            unsent.mockRestore();
        }
    });
});

describe('a file made from what the page holds', () => {
    it('says which collections it read, and no others', async () => {
        await repository.ready('players');
        await repository.set('players', 'p_1', { n: 'One' });
        repository.commit('seasons', [{ id: 's_1', doc: { t: 'open' }, merge: true }]);
        const parsed = JSON.parse(await backupFile({ here: true }));
        expect(Object.keys(parsed.read)).toContain('players');
        expect(Object.keys(parsed.read)).not.toContain('seasons');
    });
});
