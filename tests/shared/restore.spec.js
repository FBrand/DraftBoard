import { readFileSync, writeFileSync } from 'node:fs';
import { collection, doc, inviteExpert, put, remove } from './emulator.mjs';
import { test, expect, open, loaded } from './harness';
import { more, pickBoard } from '../support/header';

const DAN = 'b_2026_dan';
const SHARED = 'b_consensus_s_2026';

const manage = async (page, item) => {
    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: item }).click();
};

const exported = async (page) => {
    const download = page.waitForEvent('download', { timeout: 90_000 });
    await manage(page, 'Export Full Session…');
    const file = test.info().outputPath('backup.json');
    await (await download).saveAs(file);
    return file;
};

/** Reads the file in and returns the list of places. */
const offered = async (page, file) => {
    const chooser = page.waitForEvent('filechooser');
    await manage(page, 'Import Full Session…');
    await (await chooser).setFiles(file);
    const dialog = page.locator('.restore-dialog');
    await expect(dialog.getByRole('button', { name: 'Restore ticked' })).toBeVisible();
    await expect(dialog).not.toContainText('Comparing', { timeout: 90_000 });
    return dialog;
};

const restored = async (page, dialog) => {
    await dialog.getByRole('button', { name: 'Restore ticked' }).click();
    await expect(page.getByText(/^Restored:|^Not restored:/)).toBeVisible({ timeout: 90_000 });
    await expect(page.getByText(/^Not restored:/)).toHaveCount(0);
};

/** What differs is not ticked by itself. */
const tick = (dialog, name) => dialog.getByRole('checkbox', { name }).check();

const change = async (board, id, round) => put(`boards/${board}/entries/${id}`, { ...await doc(`boards/${board}/entries/${id}`), r: round });

test('an admin restores a board that is gone and a shared ranking that changed', async ({ browser }) => {
    test.setTimeout(300_000);
    await put('admins/lead@example.com', { addedBy: 'test-harness' });
    const { page } = await open(browser, { view: 'scouting', email: 'lead@example.com' });
    const file = await exported(page);
    const dan = await collection(`boards/${DAN}/entries`);
    const [id, entry] = Object.entries(await collection(`boards/${SHARED}/entries`))[0];

    for (const player of Object.keys(dan)) await remove(`boards/${DAN}/entries/${player}`);
    await remove(`boards/${DAN}`);
    await change(SHARED, id, 7);
    await page.reload();
    await loaded(page, 'lead@example.com');

    const dialog = await offered(page, file);
    await expect(dialog).toContainText(`Dan's board 2026: ${Object.keys(dan).length + 1} missing`);
    await expect(dialog.getByRole('checkbox', { name: /Consensus board 2026: 1 different/ })).not.toBeChecked();
    await tick(dialog, /Consensus board 2026: 1 different/);
    await restored(page, dialog);

    // Held by nobody, under its author's name, with everything it had.
    await expect.poll(async () => await doc(`boards/${DAN}`)).toMatchObject({ a: 'a_dan', o: null, l: 'Dan' });
    expect(Object.keys(await collection(`boards/${DAN}/entries`)).sort()).toEqual(Object.keys(dan).sort());
    expect((await doc(`boards/${SHARED}/entries/${id}`)).r).toBe(entry.r);
    // The publishing role was given back.
    expect((await doc('maintainers/s_2026_consensus'))?.o ?? null).toBeNull();
});

test('an expert restores their own board and is offered nobody else\x27s', async ({ browser }) => {
    test.setTimeout(300_000);
    const { page } = await open(browser, { view: 'scouting', email: 'lead@example.com' });
    await pickBoard(page, 'Dan');
    await more(page, /Claim This Board/);
    await expect.poll(async () => (await doc(`boards/${DAN}`)).o).toBeTruthy();
    const file = await exported(page);
    const [[own, mine], [other]] = Object.entries(await collection(`boards/${DAN}/entries`));
    const before = await doc(`boards/b_2026_ryan/entries/${other}`);

    await change(DAN, own, 7);
    await change('b_2026_ryan', other, 7);
    // A field no save writes, as a made-up file could bring.
    const made = JSON.parse(readFileSync(file, 'utf8'));
    made.data[`boards/${DAN}/entries`][own].zz = 'made up';
    writeFileSync(file, JSON.stringify(made));
    const stamped = (await doc(`boards/${DAN}`)).u ?? 0;
    await page.reload();
    await loaded(page, 'lead@example.com');

    const dialog = await offered(page, file);
    await tick(dialog, /Dan's board 2026: 1 different/);
    await expect(dialog.getByRole('checkbox', { name: /Ryan's board/ })).toBeDisabled();
    await expect(dialog).toContainText('nobody holds it');
    await restored(page, dialog);

    await expect.poll(async () => (await doc(`boards/${DAN}/entries/${own}`)).r).toBe(mine.r);
    expect((await doc(`boards/b_2026_ryan/entries/${other}`)).r).toBe(7);
    expect(before.r).not.toBe(7);
    expect((await doc(`boards/${DAN}/entries/${own}`)).zz).toBeUndefined();
    // As after a save: the board says its rankings changed.
    expect((await doc(`boards/${DAN}`)).u).toBeGreaterThan(stamped);
});

const uidOf = async email => Object.entries(await collection('authors')).find(([, a]) => a.e === email)[0];

test('a private chart comes back private, and the list says so', async ({ browser }) => {
    test.setTimeout(300_000);
    const { page } = await open(browser, { view: 'scouting', email: 'lead@example.com' });
    const me = await uidOf('lead@example.com');
    const row = `seasons/s_2026/charts/rosterState/scopes/${me}/rows/O-QB-0`;
    const access = `seasons/s_2026/chart_access/rosterState_${me}`;
    await put(row, { order: 0, l: 'QB', c: 2, f: 'offense', s: [{ n: 'Somebody', z: '53' }] });
    await put(access, { v: 'private', o: me });
    await page.reload();
    await loaded(page, 'lead@example.com');
    const file = await exported(page);
    expect(JSON.parse(readFileSync(file, 'utf8')).data['seasons/s_2026/chart_access']).toMatchObject({ [`rosterState_${me}`]: { v: 'private' } });
    await remove(row);
    await remove(access);
    await page.reload();
    await loaded(page, 'lead@example.com');

    const dialog = await offered(page, file);
    await expect(dialog).toContainText('Your roster 2026, private: 1 missing');
    await restored(page, dialog);
    await expect.poll(async () => (await doc(access))?.v).toBe('private');
    expect((await doc(row)).l).toBe('QB');
});

for (const noted of [true, false]) {
    test(`a board the admin holds is let go only where a restore broke off: ${noted ? 'it did' : 'they claimed it'}`, async ({ browser }) => {
        test.setTimeout(300_000);
        await put('admins/lead@example.com', { addedBy: 'test-harness' });
        const { page } = await open(browser, { view: 'scouting', email: 'lead@example.com' });
        const file = await exported(page);
        const all = Object.keys(await collection(`boards/${DAN}/entries`));
        // As a restore leaves it between creating the board and letting go: held by the admin, not all written.
        await put(`boards/${DAN}`, { ...await doc(`boards/${DAN}`), o: await uidOf('lead@example.com') });
        for (const player of all.slice(0, 3)) await remove(`boards/${DAN}/entries/${player}`);
        if (noted) await page.evaluate(id => localStorage.setItem('restore_held_v1', JSON.stringify([id])), DAN);
        await page.reload();
        await loaded(page, 'lead@example.com');

        await restored(page, await offered(page, file));
        await expect.poll(async () => Object.keys(await collection(`boards/${DAN}/entries`)).length).toBe(all.length);
        await expect.poll(async () => (await doc(`boards/${DAN}`)).o).toBe(noted ? null : await uidOf('lead@example.com'));
    });
}

test('from an admin\x27s file an expert restores only what is theirs', async ({ browser }) => {
    test.setTimeout(300_000);
    await put('admins/lead@example.com', { addedBy: 'test-harness' });
    const admin = (await open(browser, { view: 'scouting', email: 'lead@example.com' })).page;
    const file = await exported(admin);
    const [id, entry] = Object.entries(await collection(`boards/${SHARED}/entries`))[0];
    await change(SHARED, id, 7);
    await remove(`boards/${DAN}`);

    const other = (await open(browser, { view: 'scouting', email: 'other@example.com' })).page;
    const dialog = await offered(other, file);
    await expect(dialog).not.toContainText('Consensus board');
    await expect(dialog).not.toContainText('Dan\'s board');
    expect((await doc(`boards/${SHARED}/entries/${id}`)).r).not.toBe(entry.r);
});

test('an admin fills a project that has lost its boards, players and charts', async ({ browser }) => {
    test.setTimeout(400_000);
    await put('admins/lead@example.com', { addedBy: 'test-harness' });
    const { page } = await open(browser, { view: 'scouting', email: 'lead@example.com' });
    const file = await exported(page);
    const paths = [
        'seasons', 'settings', 'players', ...[SHARED, DAN, 'b_2026_ryan'].map(b => `boards/${b}/entries`),
        'seasons/s_2026/charts/rosterState/scopes/official/rows',
    ];
    const before = {};
    for (const path of paths) before[path] = Object.keys(await collection(path)).sort();
    for (const path of paths) await Promise.all(before[path].map(id => remove(`${path}/${id}`)));
    for (const board of [SHARED, DAN, 'b_2026_ryan']) await remove(`boards/${board}`);
    await page.reload();
    await loaded(page, 'lead@example.com');

    await restored(page, await offered(page, file));
    for (const path of paths) {
        await expect.poll(async () => Object.keys(await collection(path)).sort(), { message: path, timeout: 60_000 }).toEqual(before[path]);
    }
    expect((await doc(`boards/${SHARED}`)).o ?? null).toBeNull();
    expect((await doc(`boards/${DAN}`)).a).toBe('a_dan');
});

/** Exported by a build of master: a tag on the shared board, a board of one's own, a roster move, two picks, an added player. */
const MASTER = 'tests/fixtures/sessions/master.json';
const mine = async uid => Object.entries(await collection('boards')).find(([, b]) => b.l === 'Mine' && b.a === uid);

test('an expert imports a file of the old app: what was theirs there is theirs here', async ({ browser }) => {
    test.setTimeout(300_000);
    const { page, uid } = await open(browser, { view: 'scouting', email: 'lead@example.com' });
    const shared = await collection(`boards/${SHARED}/entries`);

    const dialog = await offered(page, MASTER);
    await expect(dialog.getByRole('checkbox', { name: /Mine's board 2026: \d+ missing/ })).toBeChecked();
    await expect(dialog.getByRole('checkbox', { name: /Players you added: \d+ missing/ })).toBeChecked();
    await expect(dialog.getByRole('checkbox', { name: /Your changes to the shared board 2026 from the old app/ })).toBeDisabled();
    await expect(dialog).toContainText('only an admin can write the shared board');
    await expect(dialog).toContainText('does not name for certain');
    await restored(page, dialog);

    await expect.poll(async () => (await mine(uid))?.[1]).toMatchObject({ o: uid, a: uid, v: 'expert', s: 's_2026' });
    expect((await mine(uid))[1].h, 'not marked as one browser\x27s own').toBeUndefined();
    const rows = await collection(`seasons/s_2026/charts/rosterState/scopes/${uid}/rows`);
    expect(rows, 'a chart naming somebody not matched for certain is left out').toEqual({});
    expect((await doc('players/p_zednewco')).n).toBe('Zed Newcomer');
    expect(await collection(`boards/${SHARED}/entries`), 'the show\x27s board is as it was').toEqual(shared);
});

test('an admin importing it again is offered what differs, unticked', async ({ browser }) => {
    test.setTimeout(400_000);
    await put('admins/lead@example.com', { addedBy: 'test-harness' });
    const { page, uid } = await open(browser, { view: 'scouting', email: 'lead@example.com' });
    await restored(page, await offered(page, MASTER));
    const [board] = await mine(uid);
    const [player, entry] = Object.entries(await collection(`boards/${board}/entries`))[0];
    await put(`boards/${board}/entries/${player}`, { ...entry, r: 6 });
    await page.reload();
    await loaded(page, 'lead@example.com');

    const dialog = await offered(page, MASTER);
    await expect(dialog.getByRole('checkbox', { name: /Mine's board 2026: 1 different/ })).not.toBeChecked();
    await expect(dialog.getByRole('checkbox', { name: /Mine's board 2026: \d+ missing/ })).toHaveCount(0);
    const changes = dialog.getByRole('checkbox', { name: /Your changes to the shared board 2026 from the old app/ });
    await expect(changes).toBeEnabled();
    await expect(changes).not.toBeChecked();
});

test('a remark from the old app is laid beside one written since, not over it', async ({ browser }) => {
    test.setTimeout(300_000);
    const { page, uid } = await open(browser, { view: 'scouting', email: 'lead@example.com' });
    // The fixture with a remark of one's own added, filed by board as the old app did.
    const file = JSON.parse(readFileSync(MASTER, 'utf8'));
    const read = key => JSON.parse(file.data[key]);
    const [player] = Object.entries(read('db_players')).find(([, p]) => p.n === 'Fernando Mendoza');
    const [board] = Object.entries(read('db_boards')).find(([, b]) => b.g === 'consensus');
    const [season] = Object.keys(read('db_seasons'));
    file.data[`db_evaluations/${player}/remarks`] = JSON.stringify({ [board]: { [season]: { s: [{ t: 'Said in the old app', a: 1 }] } } });
    const [here] = Object.entries(await collection('players')).find(([, p]) => p.n === 'Fernando Mendoza');
    // A file written first: what it read is saved, and the remark below is newer than that.
    await exported(page);
    await put(`evaluations/${here}/remarks/${uid}`, { s_2026: { s: [{ t: 'Said since', a: 2 }] } });

    const path = test.info().outputPath('master-remark.json');
    writeFileSync(path, JSON.stringify(file));
    const dialog = await offered(page, path);
    await expect(dialog.getByRole('checkbox', { name: /Your remarks: 1 different/ })).not.toBeChecked();
    await tick(dialog, /Your remarks: 1 different/);
    await restored(page, dialog);
    await expect.poll(async () => (await doc(`evaluations/${here}/remarks/${uid}`)).s_2026.s.map(r => r.t).sort())
        .toEqual(['Said in the old app', 'Said since']);
});

/** An expert's chart, as their page leaves it: the rows and who may see them. */
async function chartOf(uid, seen) {
    await put(`seasons/s_2026/charts/rosterState/scopes/${uid}/rows/O-QB-0`, { order: 0, l: 'QB', c: 2, f: 'offense', s: [{ n: 'Somebody', z: '53' }] });
    await put(`seasons/s_2026/chart_access/rosterState_${uid}`, { v: seen, o: uid });
}

/** What the rules kept from an export, with players' and boards' ids taken out. */
const kept = traces => [...new Set(traces.filter(t => t.startsWith('[trace] refused ')).map(t => t.slice(16)))].sort();
const chart = (stage, uid) => ['bands', 'rows'].map(part => `seasons/s_2026/charts/${stage}/scopes/${uid}/${part}`);

test('a visitor\x27s file holds an expert\x27s public chart and nothing private', async ({ browser }) => {
    test.setTimeout(300_000);
    await inviteExpert('shows@example.com');
    await put('authors/shows-uid', { n: 'Shows', e: 'shows@example.com' });
    await put('authors/hides-uid', { n: 'Hides', e: 'hides@example.com' });
    await chartOf('shows-uid', 'public');
    await chartOf('hides-uid', 'private');

    const { page, traces } = await open(browser, { view: 'scouting' });
    const { data } = JSON.parse(readFileSync(await exported(page), 'utf8'));

    expect(Object.keys(data['seasons/s_2026/chart_access'] ?? {})).toEqual(['rosterState_shows-uid']);
    expect(data['seasons/s_2026/charts/rosterState/scopes/shows-uid/rows']?.['O-QB-0']?.l).toBe('QB');
    expect(data['seasons/s_2026/charts/rosterState/scopes/hides-uid/rows']).toBeUndefined();
    // The author records hold emails; a chart nobody shared is for experts.
    expect(kept(traces)).toEqual(['authors', ...chart('fa_state_v1', 'shows-uid')]);
});

for (const admin of [false, true]) {
    test(`what the rules keep from ${admin ? 'an admin' : 'an expert'}\x27s export is named`, async ({ browser }) => {
        test.setTimeout(300_000);
        if (admin) await put('admins/lead@example.com', { addedBy: 'test-harness' });
        await put('authors/hides-uid', { n: 'Hides', e: 'hides@example.com' });
        await inviteExpert('hides@example.com');
        await chartOf('hides-uid', 'private');

        const { page, traces } = await open(browser, { view: 'scouting', email: 'lead@example.com' });
        await exported(page);
        expect(kept(traces)).toEqual(chart('rosterState', 'hides-uid'));
    });
}
