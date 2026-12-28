import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { repository } from '../../src/data/repository';
import { device } from '../../src/data/device';
import { readOwnDraft, writeOwnDraft, removeOwnDraft, openOwnDraft, ownDraftRead } from '../../src/data/ownDraft';

/** An expert's own draft is the database's; a visitor's stays in the browser. */
const PATH = 'authors/u1/drafts';
const draft = (currentPick, on = true) => ({ on, draftedPlayers: [], ourPicksLeft: [9], currentPick });
const inBrowser = () => device.get('draft', 's1', '') ?? null;
const signedIn = () => {
    vi.spyOn(repository, 'isExpert').mockReturnValue(true);
    vi.spyOn(repository, 'identity').mockReturnValue('u1');
};

beforeEach(() => {
    globalThis.resetStorage();
    repository.invalidate();
});
afterEach(() => vi.restoreAllMocks());

describe('a visitor', () => {
    it('keeps their own draft in the browser and writes nothing to the store', async () => {
        const set = vi.spyOn(repository, 'set');
        await openOwnDraft('s1');
        await writeOwnDraft('s1', draft(2));

        expect(inBrowser()).toEqual(draft(2));
        expect(readOwnDraft('s1')).toEqual(draft(2));
        expect(set).not.toHaveBeenCalled();
    });
});

describe('an expert', () => {
    it('keeps their own draft in the store, not the browser', async () => {
        signedIn();
        await openOwnDraft('s1');
        await writeOwnDraft('s1', draft(2));

        expect(repository.get(PATH, 's1')).toEqual(draft(2));
        expect(readOwnDraft('s1')).toEqual(draft(2));
        expect(inBrowser()).toBeNull();
    });

    it('takes up a draft only this browser holds, and keeps the browser\'s copy', async () => {
        await writeOwnDraft('s1', draft(7));
        signedIn();
        await openOwnDraft('s1');

        expect(readOwnDraft('s1')).toEqual(draft(7));
        expect(inBrowser()).toEqual(draft(7));
    });

    it('leaves the draft the store has', async () => {
        await repository.ready(PATH);
        await repository.set(PATH, 's1', draft(30));
        await writeOwnDraft('s1', draft(7));
        signedIn();
        await openOwnDraft('s1');

        expect(readOwnDraft('s1')).toEqual(draft(30));
    });

    it('takes it up once: a draft since removed elsewhere does not come back', async () => {
        await writeOwnDraft('s1', draft(7));
        signedIn();
        await openOwnDraft('s1');
        await repository.remove(PATH, 's1');
        await openOwnDraft('s1');

        expect(readOwnDraft('s1')).toBeNull();
    });

    it('writes nothing over a draft that could not be read', async () => {
        await writeOwnDraft('s1', draft(7));
        signedIn();
        vi.spyOn(repository, 'hasRead').mockReturnValue(false);
        const set = vi.spyOn(repository, 'set');
        await openOwnDraft('s1');
        await writeOwnDraft('s1', draft(8));

        expect(ownDraftRead()).toBe(false);
        expect(set).not.toHaveBeenCalled();
        expect(inBrowser()).toEqual(draft(7));
    });

    it('removes it from the store and the browser', async () => {
        await writeOwnDraft('s1', draft(7));
        signedIn();
        await openOwnDraft('s1');
        await removeOwnDraft('s1');

        expect(readOwnDraft('s1')).toBeNull();
        expect(inBrowser()).toBeNull();
    });
});
