/** The New Board window: the file button, whose board it becomes and who can see it. */
import { collection, put } from '../../shared/emulator.mjs';
import { test, expect, open } from '../../shared/harness';
import { more } from '../../support/header';

const ME = 'second@example.com';
const OTHER = 'other@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const T = (...g) => g.flatMap(x => [`@SPECS:${x}`, `@GUIDE:${x}`]);
const box = page => page.locator('.new-board');
const create = page => box(page).getByRole('button', { name: 'Create Board', exact: true });
const made = async label => Object.values(await collection('boards')).filter(b => b.l === label && !b.x);

async function window_(browser) {
    await put('settings/show', { s: await season() });
    const other = await open(browser, { view: 'scouting', email: OTHER });
    await other.close();
    const it = await open(browser, { view: 'scouting', email: ME });
    await it.page.waitForTimeout(3000);
    await more(it.page, 'New Board');
    await box(it.page).getByLabel('Board Name').fill('Golive Board');
    return it;
}
const done = async page => {
    await create(page).click();
    await expect(box(page)).toHaveCount(0, { timeout: 30_000 });
    await page.waitForTimeout(3000);
};

test.describe('S30 "Choose file"', () => {
    const csv = { name: 'board.csv', mimeType: 'text/csv', buffer: Buffer.from('name,position,school\nGolive Filed,QB,Nowhere\n') };
    const fromFile = async page => {
        await box(page).getByLabel('Start From').selectOption('csv');
        return box(page).getByRole('button', { name: 'Choose file…' });
    };
    test('happy: it opens the chooser and the file fills the board', { tag: T('boards', 'files') }, async ({ browser }) => {
        const { page } = await window_(browser);
        const button = await fromFile(page);
        const chooser = page.waitForEvent('filechooser');
        await button.click();
        await (await chooser).setFiles(csv);
        await create(page).click();
        /* Names nobody knows are looked at before the board is made. */
        const review = page.locator('.modal-content.add-prospects');
        await expect(review).toContainText('All clear', { timeout: 60_000 });
        await review.getByRole('button', { name: /^(Import|Add \d+)/ }).click();
        await expect.poll(async () => Object.values(await collection('boards')).map(b => b.l), { timeout: 30_000 }).toContain('Golive Board');
        /* A write of its own, which may land after the board. */
        await expect.poll(async () => Object.values(await collection('players')).map(p => p.n), { timeout: 30_000 }).toContain('Golive Filed');
    });
    test('bad: without a file nothing can be created', { tag: T('boards', 'files') }, async ({ browser }) => {
        const { page } = await window_(browser);
        await fromFile(page);
        await expect(create(page)).toBeDisabled();
    });
    test('bad: a file chosen and then Cancel makes no board', { tag: T('boards', 'files') }, async ({ browser }) => {
        const { page } = await window_(browser);
        const button = await fromFile(page);
        const chooser = page.waitForEvent('filechooser');
        await button.click();
        await (await chooser).setFiles(csv);
        await box(page).getByRole('button', { name: 'Cancel' }).click();
        await page.waitForTimeout(3000);
        expect(await made('Golive Board')).toHaveLength(0);
    });
});

test.describe('S31 the author of a new board', () => {
    const author = page => box(page).getByLabel('Author');
    test('happy: made for another expert, it is theirs', { tag: T('boards', 'sign-in') }, async ({ browser }) => {
        const { page, uid } = await window_(browser);
        const theirs = Object.entries(await collection('authors')).find(([, a]) => a.e === OTHER)[0];
        await author(page).selectOption(theirs);
        await done(page);
        const [board] = await made('Golive Board');
        expect(JSON.stringify(board)).toContain(theirs);
        expect(board.o ?? null).not.toBe(uid);
    });
    test('bad: left alone it is my own', { tag: T('boards') }, async ({ browser }) => {
        const { page, uid } = await window_(browser);
        await expect(author(page)).toHaveValue(uid);
        await done(page);
        expect((await made('Golive Board'))[0].o).toBe(uid);
    });
    test('bad: another chosen and then Cancel makes no board', { tag: T('boards') }, async ({ browser }) => {
        const { page } = await window_(browser);
        const theirs = Object.entries(await collection('authors')).find(([, a]) => a.e === OTHER)[0];
        await author(page).selectOption(theirs);
        await box(page).getByRole('button', { name: 'Cancel' }).click();
        await page.waitForTimeout(3000);
        expect(await made('Golive Board')).toHaveLength(0);
    });
});

test.describe('S32 who can see a new board', () => {
    const who = page => box(page).getByLabel('Who can see it');
    const seen = async value => {
        const [board] = await made('Golive Board');
        return JSON.stringify(board).includes(`"${value}"`);
    };
    test('happy: "Everyone" is stored', { tag: T('boards', 'viewer') }, async ({ browser }) => {
        const { page } = await window_(browser);
        await who(page).selectOption('public');
        await done(page);
        expect(await seen('public')).toBe(true);
    });
    test('bad: left alone it is not shown to viewers', { tag: T('boards', 'viewer') }, async ({ browser }) => {
        const { page } = await window_(browser);
        await expect(who(page)).toHaveValue('expert');
        await done(page);
        expect(await seen('public')).toBe(false);
    });
    test('bad: "Just you" is not shown to viewers either', { tag: T('boards', 'viewer') }, async ({ browser }) => {
        const { page } = await window_(browser);
        await who(page).selectOption('private');
        await done(page);
        expect(await seen('private')).toBe(true);
        expect(await seen('public')).toBe(false);
    });
});
