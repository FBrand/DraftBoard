import { describe, it, expect, beforeEach } from 'vitest';
import { exportSession, importSession, sessionFilename, SESSION_VERSION } from '../../src/utils/appSession';
import { isOwnedKey, ownedKeys } from '../../src/utils/appStorage';
import { device } from '../../src/data/device';
import { disk } from '../support/memoryBacking';

/**
 * The session bundle — every stage in one file, and back again.
 *
 * Replaces `session.spec.js`, which drove this through the browser: "exports
 * every stage and restores it after a wipe" and "rejects a non-session file
 * without destroying current state". It is a function of storage, so it runs
 * here in milliseconds instead of behind two app boots.
 *
 * The second of those is the one that matters. An import that validates as it
 * writes leaves you with neither the old session nor the new one, and this is
 * the only copy of a whole offseason.
 */
const file = data => JSON.stringify({ format: 'draftboard-session', version: 1, data });
const put = pairs => importSession(file(pairs));
const held = () => JSON.parse(exportSession()).data;
const stillThere = () => expect(held()).toEqual(A_SESSION);

// One key from each stage, plus a board (whose key contains its id, so no
// literal list can name it) and a repository collection.
// Every collection is a path under db_, and the handful of settings that are
// not documents are named exactly. There are no other families: the legacy
// per-stage and per-board key prefixes are gone with the code that read them.
const A_SESSION = {
    db_players: '{"p1":{"n":"Fernando Mendoza"}}',
    'db_boards/b1/entries': '{"p1":{"r":1,"w":1}}',
    'db_seasons/s1/charts/rosterState/rows': '{"qb":{"l":"QB","s":[]}}',
    db_draft_state: '{"s1":{"value":{"currentPick":1}}}',
    draft_board_view: 'scouting',
    session_team_v1: 'KC',
};

beforeEach(() => { globalThis.resetStorage(); });

describe('exporting a session', () => {
    it('carries every stage, including the boards no fixed list can name', async () => {
        await put(A_SESSION);
        const bundle = JSON.parse(exportSession());

        expect(bundle.format).toBe('draftboard-session');
        expect(bundle.version).toBe(SESSION_VERSION);
        expect(bundle.data).toEqual(A_SESSION);
    });

    it('leaves keys the app does not own out of the bundle', async () => {
        await put(A_SESSION);
        localStorage.setItem('some_other_app', 'not ours');
        expect(held().some_other_app).toBeUndefined();
    });

    it('names each part as files always have', async () => {
        const all = {
            ...A_SESSION,
            db_own_firebase_v1: '{"mine":{"players":{"p1":{"n":"Mine"}}},"v":4}',
            own_draft_s_2026: '{"on":true}',
            pending_writes_v1: '[{"collection":"boards","id":"b1","doc":{"l":"x"}}]',
        };
        // Unsent writes are in a file, and are never taken from one.
        await importSession(JSON.stringify({ format: 'draftboard-session', version: 1, owner: { id: 'local' }, data: all }));
        const { pending_writes_v1: _sent, ...taken } = all;
        expect(Object.keys(held()).sort()).toEqual(Object.keys(taken).sort());
        expect(JSON.parse(held().db_own_firebase_v1)).toEqual(JSON.parse(all.db_own_firebase_v1));
    });

    it('names the file by the day it was written', () => {
        expect(sessionFilename()).toMatch(/^draftboard_session_\d{4}-\d{2}-\d{2}\.json$/);
    });
});

describe('importing a session', () => {
    it('round-trips: export, wipe, import, and every stage is back', async () => {
        await put(A_SESSION);
        const bundle = exportSession();

        globalThis.resetStorage();
        expect(held()).toEqual({});

        const { restored } = await importSession(bundle);
        expect(restored.sort()).toEqual(Object.keys(A_SESSION).sort());
        stillThere();
    });

    it('clears a stage the incoming file does not mention, rather than leaving the old one', async () => {
        // Otherwise importing a session recorded before free agency existed
        // would silently keep whatever free-agency state was in the browser.
        await put(A_SESSION);
        const { db_draft_state: _left, ...trimmed } = A_SESSION;

        await put(trimmed);
        expect(held()).toEqual(trimmed);
    });

    it('ignores keys it does not own rather than writing whatever it is handed', async () => {
        await put({ ...A_SESSION, evil_key: 'x' });
        expect(localStorage.getItem('evil_key')).toBeNull();
        stillThere();
    });
});

describe('a file that is not a session', () => {
    // Every one of these must leave the current session untouched. The app has
    // no other copy.
    const survives = async (text, message) => {
        await put(A_SESSION);
        await expect(importSession(text)).rejects.toThrow(message);
        stillThere();
    };

    it('rejects something that is not JSON at all', async () => {
        await survives('this is not json', /could not parse JSON/);
    });

    it('rejects JSON that is some other app’s file', async () => {
        await survives(JSON.stringify({ format: 'something-else', data: {} }), /Not a DraftBoard session file/);
    });

    it('refuses a file from a newer version of the app rather than guessing', async () => {
        await survives(JSON.stringify({ format: 'draftboard-session', version: SESSION_VERSION + 1, data: A_SESSION }),
            /newer than this app supports/);
    });

    it('rejects a session with no data', async () => {
        await survives(JSON.stringify({ format: 'draftboard-session', version: 1 }), /no data/);
    });

    it('rejects a session whose data is all keys we do not own', async () => {
        await survives(file({ nope: 'x' }), /no recognizable DraftBoard data/);
    });
});

describe('which keys the app owns', () => {
    it('claims the fixed ones and the families that grow', () => {
        expect(isOwnedKey('draft_board_view')).toBe(true);
        expect(isOwnedKey('db_players')).toBe(true);
        expect(isOwnedKey('db_boards/b1/entries')).toBe(true);
        expect(isOwnedKey('db_seasons/s1/charts/rosterState/rows')).toBe(true);
        expect(isOwnedKey('some_other_app')).toBe(false);
        // The legacy families are not claimed any more — nothing writes them.
        expect(isOwnedKey('scouting_board_v1__anything')).toBe(false);
    });

    it('enumerates only the settings actually present', () => {
        localStorage.setItem('session_team_v1', 'KC');
        localStorage.setItem('db_players', '{}');
        expect(ownedKeys()).toEqual(['session_team_v1']);
    });
});

describe('an import that cannot be finished', () => {
    const rejected = async (value) => {
        await put(A_SESSION);
        await expect(put({ ...A_SESSION, db_players: value })).rejects.toThrow(/damaged at "db_players"/);
        stillThere();
    };

    it('touches nothing when any record in the file is damaged', async () => {
        await rejected('{"p1":"not a record"}');
    });

    it.each([['nothing at all', null], ['an object instead of text', { p1: { n: 'Him' } }]])('touches nothing when a collection holds %s', async (_, value) => {
        await rejected(value);
    });

    it('puts the old session back when it cannot be stored', async () => {
        await put(A_SESSION);
        disk.fails = true;

        await expect(put({ ...A_SESSION, db_players: '{"p9":{"n":"Somebody Else"}}' })).rejects.toThrow(/Nothing was changed/);
        disk.fails = false;
        await device.retry();
        stillThere();
    });
});
