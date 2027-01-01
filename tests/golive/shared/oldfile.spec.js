/**
 * A file of the old app, which everybody on the old site brings over on the day of the switch: row M12c of
 * tests/golive/INVENTORY.md. What an expert's import restores when accepted is in
 * tests/shared/restore.spec.js ("an expert imports a file of the old app"); here the rest of the row.
 */
import { collection, collectionGroup, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';
import { answerReview } from '../../support/review';
import { importBackup } from '../../support/header';

const LEAD = 'lead@example.com';
/** Exported by a build of master: a tag on the shared board, a board of one's own, a roster move, two picks, an added player. */
const MASTER = 'tests/fixtures/sessions/master.json';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const database = async () => {
    const all = {};
    for (const c of ['players', 'boards', 'seasons', 'settings']) all[c] = await collection(c);
    for (const g of ['rows', 'bands', 'entries']) all[g] = await collectionGroup(g);
    return JSON.stringify(all);
};
const dialog = page => page.locator('.restore-dialog');
const restore = page => dialog(page).getByRole('button', { name: 'Restore ticked' });

async function offered(browser, email = LEAD) {
    await put('settings/show', { s: await season() });
    const it = await open(browser, { view: 'scouting', email });
    await it.page.waitForTimeout(3000);
    const held = await database();
    await importBackup(it.page, MASTER);
    await answerReview(it.page);
    await expect(restore(it.page)).toBeVisible();
    await expect(dialog(it.page)).not.toContainText('Comparing', { timeout: 90_000 });
    return { ...it, held };
}

test('M12c happy: before a yes nothing is written, and the list says what would be', { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
    test.setTimeout(240_000);
    const it = await offered(browser);
    await expect(dialog(it.page).getByRole('checkbox', { name: /Mine's board 2026: \d+ missing/ })).toBeChecked();
    await expect(dialog(it.page).getByRole('checkbox', { name: /Player corrections from the old app/ })).not.toBeChecked();
    expect(await database()).toBe(it.held);
});
test('M12c happy: unticked, a line is not restored while the ticked ones are', { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
    test.setTimeout(240_000);
    const it = await offered(browser);
    await dialog(it.page).getByRole('checkbox', { name: /Players you added: \d+ missing/ }).uncheck();
    await restore(it.page).click();
    await expect(it.page.getByText(/^Restored:|^Not restored:/)).toBeVisible({ timeout: 90_000 });
    expect(Object.values(await collection('players')).filter(p => p.n === 'Zed Newcomer')).toEqual([]);
    expect(Object.values(await collection('boards')).filter(b => b.l === 'Mine')).toHaveLength(1);
});
test('M12c bad: closed, nothing is written, then or after a reload', { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
    test.setTimeout(240_000);
    const it = await offered(browser);
    await dialog(it.page).getByRole('button', { name: 'Close' }).click();
    await expect(dialog(it.page)).toHaveCount(0);
    await it.page.reload();
    await loaded(it.page, LEAD);
    await it.page.waitForTimeout(5000);
    expect(await database()).toBe(it.held);
});
test('M12c bad: with nothing ticked nothing can be restored', { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
    test.setTimeout(240_000);
    const it = await offered(browser);
    const ticked = dialog(it.page).getByRole('checkbox', { checked: true });
    for (let n = await ticked.count(); n > 0; n = await ticked.count()) await ticked.first().uncheck();
    await expect(restore(it.page)).toBeDisabled();
    expect(await database()).toBe(it.held);
});
test('M12c bad: the same file a second time adds nothing twice', { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
    test.setTimeout(300_000);
    const it = await offered(browser);
    await restore(it.page).click();
    await expect(it.page.getByText(/^Restored:|^Not restored:/)).toBeVisible({ timeout: 90_000 });
    await it.page.waitForTimeout(5000);
    await it.page.reload();
    await loaded(it.page, LEAD);
    await it.page.waitForTimeout(5000);
    await importBackup(it.page, MASTER);
    await answerReview(it.page);
    await it.page.waitForTimeout(8000);
    if (await restore(it.page).count() && await restore(it.page).isEnabled()) await restore(it.page).click();
    await it.page.waitForTimeout(8000);
    expect(Object.values(await collection('players')).filter(p => p.n === 'Zed Newcomer')).toHaveLength(1);
    expect(Object.values(await collection('boards')).filter(b => b.l === 'Mine')).toHaveLength(1);
});

/* Somebody with no sign-in on the shared build: the file stays in their browser. */
async function visitor(browser) {
    await put('settings/show', { s: await season() });
    const it = await open(browser, { view: 'roster' });
    await expect(it.page.locator('.rv-slot.filled').first()).toBeVisible({ timeout: 45_000 });
    await it.page.waitForTimeout(3000);
    const held = await database();
    const before = await it.page.locator('.rv-slot-name').allInnerTexts();
    await importBackup(it.page, MASTER);
    return { ...it, held, before };
}
test('M12c happy: a viewer\x27s old roster is shown to them and the database is not touched', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:files', '@GUIDE:files', '@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
    test.setTimeout(240_000);
    const it = await visitor(browser);
    await answerReview(it.page);
    await it.page.evaluate(() => { window.__same = true; });
    await it.page.getByRole('button', { name: 'Replace everything' }).click();
    await it.page.waitForFunction(() => !window.__same, null, { timeout: 60_000 });
    await expect(it.page.locator('.roster-ir')).toContainText('Tyquan Thornton', { timeout: 45_000 });
    expect(await database()).toBe(it.held);
});
test('M12c bad: a viewer who says no keeps what was there', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:files', '@GUIDE:files', '@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
    test.setTimeout(240_000);
    const it = await visitor(browser);
    await answerReview(it.page);
    await it.page.locator('.modal-content', { has: it.page.getByRole('button', { name: 'Replace everything' }) })
        .getByRole('button', { name: 'Cancel' }).click();
    await it.page.reload();
    await expect(it.page.locator('.rv-slot.filled').first()).toBeVisible({ timeout: 45_000 });
    await it.page.waitForTimeout(3000);
    expect(await it.page.locator('.rv-slot-name').allInnerTexts()).toEqual(it.before);
    expect(await database()).toBe(it.held);
});

test.describe('M12h closing the list of an old file', () => {
    const tags = { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:backup', '@GUIDE:backup'] };
    const cross = page => dialog(page).locator('.close-btn');
    test('happy: × closes it and nothing is written', tags, async ({ browser }) => {
        test.setTimeout(240_000);
        const it = await offered(browser);
        await cross(it.page).click();
        await expect(dialog(it.page)).toHaveCount(0);
        await it.page.waitForTimeout(3000);
        expect(await database()).toBe(it.held);
    });
    test('bad: a click on the list itself keeps it open', tags, async ({ browser }) => {
        test.setTimeout(240_000);
        const it = await offered(browser);
        await dialog(it.page).locator('h2').click();
        await expect(dialog(it.page)).toBeVisible();
    });
    test('bad: closed by the × after unticking, nothing is written after a reload', tags, async ({ browser }) => {
        test.setTimeout(240_000);
        const it = await offered(browser);
        await dialog(it.page).getByRole('checkbox', { name: /Players you added: \d+ missing/ }).uncheck();
        await cross(it.page).click();
        await it.page.reload();
        await loaded(it.page, LEAD);
        await it.page.waitForTimeout(5000);
        expect(await database()).toBe(it.held);
    });
});
