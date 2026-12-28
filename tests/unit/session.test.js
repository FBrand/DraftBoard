import { describe, it, expect, beforeEach } from 'vitest';
import { importSession, sessionFilename, SESSION_VERSION } from '../../src/utils/appSession';
import { oldFile } from '../support/oldFile';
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
const held = () => Object.fromEntries(Object.entries(JSON.parse(oldFile()).data)
    .map(([k, v]) => [k, /^(db_|own_)/.test(k) ? JSON.parse(v) : v]));
const stillThere = () => expect(held()).toEqual(parsed(A_SESSION));
const parsed = data => Object.fromEntries(Object.entries(data).map(([k, v]) => [k, /^(db_|own_)/.test(k) ? JSON.parse(v) : v]));
const own = mine => JSON.stringify({ mine, v: 4 });

// Own work over a backend, a draft of one's own, and the settings named exactly.
const WORK = {
    players: { p1: { n: 'Fernando Mendoza' } },
    'boards/b1/entries': { p1: { r: 1, w: 1 } },
    // 'local' is who the in-memory store says is here: a visitor takes a file's work as their own.
    'seasons/s1/charts/rosterState/scopes/local/rows': { qb: { l: 'QB', s: [] } },
    draft_state: { s1: { value: { currentPick: 1 } } },
};
const A_SESSION = {
    db_own_memory_v1: own(WORK),
    own_draft_s_2026: '{"on":true}',
    athletic_matrix_url: 'https://example.com/matrix',
    session_team_v1: 'KC',
};

beforeEach(() => { globalThis.resetStorage(); });

describe('a session file', () => {
    it('names the file by the day it was written', () => {
        expect(sessionFilename()).toMatch(/^draftboard_session_\d{4}-\d{2}-\d{2}\.json$/);
    });
});

describe('importing a session', () => {
    it('round-trips: export, wipe, import, and every stage is back', async () => {
        await put(A_SESSION);
        const bundle = oldFile();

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
        const { own_draft_s_2026: _left, ...trimmed } = A_SESSION;

        await put(trimmed);
        expect(held()).toEqual(parsed(trimmed));
    });

    it('takes an older file without which tab was open', async () => {
        await put({ ...A_SESSION, draft_board_view: 'udfa' });
        expect(localStorage.getItem('draft_board_view')).toBeNull();
        stillThere();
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
        await expect(put({ ...A_SESSION, db_own_memory_v1: value })).rejects.toThrow(/damaged at "db_own_memory_v1"/);
        stillThere();
    };

    it('touches nothing when any record in the file is damaged', async () => {
        await rejected(own({ players: { p1: 'not a record' } }));
    });

    it.each([['nothing at all', null], ['an object instead of text', { p1: { n: 'Him' } }]])('touches nothing when a collection holds %s', async (_, value) => {
        await rejected(value);
    });

    it('puts the old session back when it cannot be stored', async () => {
        await put(A_SESSION);
        disk.fails = true;

        await expect(put({ ...A_SESSION, db_own_memory_v1: own({ players: { p9: { n: 'Somebody Else' } } }) })).rejects.toThrow(/Nothing was changed/);
        disk.fails = false;
        await device.retry();
        stillThere();
    });
});
