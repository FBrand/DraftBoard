/**
 * The restore dialog, which only somebody signed in is shown. What it offers,
 * ticks and calls: tests/unit/restore.test.js. What it writes and reads, against
 * the rules: tests/rules/restoreWrites.test.js.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { collection, doc, put } from './emulator.mjs';
import { test, expect, open, loaded } from './harness';
import { answerReview } from '../support/review';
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

/** Reads the file in and returns the list of places. `asked`: what comes before it. */
const offered = async (page, file, asked = async () => {}) => {
    const chooser = page.waitForEvent('filechooser');
    await manage(page, 'Import Full Session…');
    await (await chooser).setFiles(file);
    await asked(page);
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

// X (L): stays until there is a backend with a sign-in and no database.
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

/** Exported by a build of master: a tag on the shared board, a board of one's own, a roster move, two picks, an added player. */
const MASTER = 'tests/fixtures/sessions/master.json';
const mine = async uid => Object.entries(await collection('boards')).find(([, b]) => b.l === 'Mine' && b.a === uid);

// X (L): stays until there is a backend with a sign-in and no database.
test('an expert imports a file of the old app: what was theirs there is theirs here', async ({ browser }) => {
    test.setTimeout(300_000);
    const { page, uid } = await open(browser, { view: 'scouting', email: 'lead@example.com' });
    const shared = await collection(`boards/${SHARED}/entries`);

    const dialog = await offered(page, MASTER, answerReview);
    await expect(dialog.getByRole('checkbox', { name: /Mine's board 2026: \d+ missing/ })).toBeChecked();
    // The old file says nothing about who may see the chart: theirs to tick.
    const roster = dialog.getByRole('checkbox', { name: /Your roster 2026, visible to experts.*missing/ });
    await expect(roster).not.toBeChecked();
    await roster.check();
    await expect(dialog.getByRole('checkbox', { name: /Player corrections from the old app/ })).not.toBeChecked();
    await expect(dialog.getByRole('listitem').filter({ hasText: 'Niles King: position DE to LB' })).toBeVisible();
    await expect(dialog.getByRole('checkbox', { name: /Players you added: \d+ missing/ })).toBeChecked();
    await expect(dialog.getByRole('checkbox', { name: /Your changes to the shared board 2026 from the old app/ })).toBeDisabled();
    await expect(dialog).toContainText('only an admin can write the shared board');
    await restored(page, dialog);

    await expect.poll(async () => (await mine(uid))?.[1]).toMatchObject({ o: uid, a: uid, v: 'expert', s: 's_2026' });
    expect((await mine(uid))[1].h, 'not marked as one browser\x27s own').toBeUndefined();
    const bands = await collection(`seasons/s_2026/charts/rosterState/scopes/${uid}/bands`);
    expect(JSON.stringify(bands.reserve), 'their roster move').toContain('Tyquan Thornton');
    expect((await doc('players/p_zednewco')).n).toBe('Zed Newcomer');
    expect(await collection(`boards/${SHARED}/entries`), 'the show\x27s board is as it was').toEqual(shared);
});
