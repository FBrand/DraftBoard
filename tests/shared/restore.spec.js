import { collection, doc, put, remove } from './emulator.mjs';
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
});

const uidOf = async email => Object.entries(await collection('authors')).find(([, a]) => a.e === email)[0];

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
