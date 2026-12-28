/** A board copied through the screen: what reaches the database, and back from a file. */
import { collection, doc, remove } from './emulator.mjs';
import { test, expect, open, loaded } from './harness';
import { more, pickBoard } from '../support/header';

const DAN = 'b_2026_dan';
const made = async label => Object.entries(await collection('boards')).find(([, b]) => b.l === label);
const manage = async (page, item) => {
    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: item }).click();
};

// X (L): stays until there is a backend with a sign-in and no database.
test('an expert copies a board for themselves and for another, and gets theirs back from a backup', async ({ browser }) => {
    test.setTimeout(300_000);
    const other = await open(browser, { email: 'second@example.com' });
    const { page, uid } = await open(browser, { view: 'scouting', email: 'lead@example.com' });
    await pickBoard(page, 'Dan');
    const source = await collection(`boards/${DAN}/entries`);
    const ranked = Object.values(source).filter(e => e.r).length;
    expect(ranked).toBeGreaterThan(50);

    const create = async (label) => {
        await page.getByLabel('Board Name').fill(label);
        await page.getByRole('button', { name: 'Create Board', exact: true }).click();
        await expect.poll(async () => !!await made(label), { timeout: 30_000 }).toBe(true);
        await expect(page.locator('.new-board')).toHaveCount(0);
    };

    // "Copy this board…" starts from the board on screen.
    await more(page, 'Copy this board…');
    await expect(page.getByLabel('Start From')).toHaveValue(DAN);
    await page.getByLabel('Author').selectOption(other.uid);
    await create('Theirs');
    const [theirs, record] = await made('Theirs');
    expect(record).toMatchObject({ a: other.uid, o: null });

    // "New Board…" can start from any board, and is one's own unless said otherwise.
    await more(page, 'New Board…');
    await page.getByLabel('Start From').selectOption(DAN);
    await create('Mine');
    const [mine, own] = await made('Mine');
    expect(own).toMatchObject({ a: uid, o: uid });
    for (const id of [mine, theirs]) {
        const copied = await collection(`boards/${id}/entries`);
        expect(Object.values(copied).filter(e => e.r).length).toBe(ranked);
    }

    const download = page.waitForEvent('download', { timeout: 90_000 });
    await manage(page, 'Export Full Session…');
    const file = test.info().outputPath('backup.json');
    await (await download).saveAs(file);

    const [player] = Object.keys(await collection(`boards/${mine}/entries`));
    const before = await doc(`boards/${mine}/entries/${player}`);
    await remove(`boards/${mine}/entries/${player}`);
    await page.reload();
    await loaded(page, 'lead@example.com');
    const chooser = page.waitForEvent('filechooser');
    await manage(page, 'Import Full Session…');
    await (await chooser).setFiles(file);
    const dialog = page.locator('.restore-dialog');
    await expect(dialog).not.toContainText('Comparing', { timeout: 90_000 });
    await expect(dialog.getByRole('checkbox', { name: /Mine's board 2026: 1 missing/ })).toBeChecked();
    await dialog.getByRole('button', { name: 'Restore ticked' }).click();
    await expect.poll(async () => doc(`boards/${mine}/entries/${player}`), { timeout: 90_000 }).toEqual(before);
});

// X (L): stays until there is a backend with a sign-in and no database.
test('a refused write keeps the file\'s review, and the second try makes nobody twice', async ({ browser }) => {
    test.setTimeout(240_000);
    const other = await open(browser, { email: 'second@example.com' });
    const { page } = await open(browser, { view: 'scouting', email: 'lead@example.com' });
    const csv = 'group,name,position\n1.1,Quill Ashgrove,QB\n';

    await more(page, 'New Board…');
    await page.getByLabel('Board Name').fill('From a file');
    await page.getByLabel('Author').selectOption(other.uid);
    await expect(page.getByLabel('Who can see it').locator('option[value="private"]'))
        .toHaveText('Only the author, once claimed; until then every expert');
    await page.getByLabel('Start From').selectOption('csv');
    await page.locator('.new-board input[type="file"]')
        .setInputFiles({ name: 'board.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await page.getByRole('button', { name: 'Create Board', exact: true }).click();
    const review = page.locator('.modal-content.add-prospects');
    await expect(review.locator('.ap-item')).toHaveCount(1);

    await page.route(/documents:commit/, route => route.fulfill({
        status: 403, contentType: 'application/json',
        body: JSON.stringify({ error: { code: 403, status: 'PERMISSION_DENIED', message: 'no' } }),
    }));
    await review.getByRole('button', { name: /to board$/ }).click();
    await expect(review).toContainText('Nothing was changed', { timeout: 30_000 });
    await expect(review.locator('.ap-item')).toHaveCount(1);
    expect(await made('From a file')).toBeUndefined();

    await page.unroute(/documents:commit/);
    await review.getByRole('button', { name: /to board$/ }).click();
    await expect(review).toHaveCount(0, { timeout: 30_000 });
    const [board] = await made('From a file');
    const players = Object.entries(await collection('players')).filter(([, p]) => p.n === 'Quill Ashgrove');
    expect(players).toHaveLength(1);
    expect(Object.keys(await collection(`boards/${board}/entries`))).toEqual([players[0][0]]);
});
