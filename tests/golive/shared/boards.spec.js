/** S15 to S18 and S21: making, copying, renaming, deleting and exporting a board. */
import { readFileSync } from 'node:fs';
import { collection, put } from '../../shared/emulator.mjs';
import { test, expect, open } from '../../shared/harness';
import { more, moreItem, openMore, pickBoard } from '../../support/header';

const DAN = 'b_2026_dan';
const LEAD = 'lead@example.com';
const boards = async () => Object.entries(await collection('boards'));
const named = async label => (await boards()).find(([, b]) => b.l === label);
const count = async () => (await boards()).length;
const ranked = async id => Object.values(await collection(`boards/${id}/entries`)).filter(e => e.r).length;

const expert = browser => open(browser, { view: 'scouting', email: LEAD });
const form = page => page.locator('.new-board');
const create = page => page.getByRole('button', { name: 'Create Board', exact: true });
const csv = (name, text) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });

async function make(page, label, start) {
    await more(page, 'New Board');
    await page.getByLabel('Board Name').fill(label);
    if (start) await page.getByLabel('Start From').selectOption(start);
    await create(page).click();
    await expect(form(page)).toHaveCount(0, { timeout: 30_000 });
    await expect.poll(async () => !!await named(label), { timeout: 30_000 }).toBe(true);
    return named(label);
}

test.describe('S15 New Board', () => {
    test('happy: an empty board is one\'s own, for experts, with nobody ranked', { tag: ['@SPECS:boards', '@GUIDE:boards'] }, async ({ browser }) => {
        const { page, uid } = await expert(browser);
        const [id, record] = await make(page, 'Fresh');
        expect(record).toMatchObject({ a: uid, o: uid, v: 'expert' });
        expect(await ranked(id)).toBe(0);
    });

    test('bad: no name, a blank name or a CSV with no file cannot be created', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:files', '@GUIDE:files'] }, async ({ browser }) => {
        const { page } = await expert(browser);
        const before = await count();
        await more(page, 'New Board');
        await expect(create(page)).toBeDisabled();
        await page.getByLabel('Board Name').fill('   ');
        await expect(create(page)).toBeDisabled();
        await page.getByLabel('Board Name').fill('Filled');
        await page.getByLabel('Start From').selectOption('csv');
        await expect(create(page)).toBeDisabled();
        expect(await count()).toBe(before);
    });

    for (const [what, text] of [['without a name column', 'round,tier\n1,1\n'], ['that is empty', ''], ['that is not a table', '{"a":1}']]) {
        test(`bad: a file ${what} is refused and no board is made`, { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:files', '@GUIDE:files'] }, async ({ browser }) => {
            const { page } = await expert(browser);
            const before = await count();
            await more(page, 'New Board');
            await page.getByLabel('Board Name').fill('From file');
            await page.getByLabel('Start From').selectOption('csv');
            await form(page).locator('input[type=file]').setInputFiles(csv('b.csv', text));
            await create(page).click();
            await expect(form(page).locator('.ap-error')).toContainText(/No players|name column/i, { timeout: 30_000 });
            expect(await count()).toBe(before);
        });
    }

    for (const [how, leave] of [
        ['Cancel', page => form(page).getByRole('button', { name: 'Cancel' }).click()],
        ['Escape', page => page.keyboard.press('Escape')],
        ['the cross', page => form(page).locator('.close-button').click()],
    ]) {
        test(`bad: leaving with ${how} makes nothing`, { tag: ['@SPECS:boards', '@GUIDE:boards'] }, async ({ browser }) => {
            const { page } = await expert(browser);
            const before = await count();
            await more(page, 'New Board');
            await page.getByLabel('Board Name').fill('Never');
            await leave(page);
            await expect(form(page)).toHaveCount(0);
            expect(await count()).toBe(before);
        });
    }

    test('bad: two clicks on Create make one board', { tag: ['@SPECS:boards', '@GUIDE:boards'] }, async ({ browser }) => {
        const { page } = await expert(browser);
        const before = await count();
        await more(page, 'New Board');
        await page.getByLabel('Board Name').fill('Once');
        await create(page).dblclick();
        await expect(form(page)).toHaveCount(0, { timeout: 30_000 });
        await page.waitForTimeout(2000);
        expect(await count()).toBe(before + 1);
    });
});

test.describe('S16 Copy this board', () => {
    test('happy: the copy holds the same ranking and the source is left alone', { tag: ['@SPECS:boards', '@GUIDE:boards'] }, async ({ browser }) => {
        const { page, uid } = await expert(browser);
        await pickBoard(page, 'Dan');
        const source = await collection(`boards/${DAN}/entries`);
        await more(page, 'Copy this board');
        await expect(page.getByLabel('Start From')).toHaveValue(DAN);
        await page.getByLabel('Board Name').fill('My Dan');
        await create(page).click();
        await expect.poll(async () => !!await named('My Dan'), { timeout: 30_000 }).toBe(true);
        const [id, record] = await named('My Dan');
        expect(record).toMatchObject({ a: uid, o: uid });
        expect(await ranked(id)).toBe(Object.values(source).filter(e => e.r).length);
        expect(await collection(`boards/${DAN}/entries`)).toEqual(source);
    });

    test('bad: a visitor\'s copy never reaches the database', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:boards', '@GUIDE:boards'] }, async ({ browser }) => {
        const { page } = await open(browser, { view: 'scouting' });
        await pickBoard(page, 'Dan');
        const before = await count();
        await more(page, 'Copy this board');
        await expect(page.getByLabel('Author')).toHaveCount(0);
        await expect(page.getByLabel('Who can see it')).toHaveCount(0);
        await page.getByLabel('Board Name').fill('Visitor copy');
        await create(page).click();
        await expect(form(page)).toHaveCount(0, { timeout: 30_000 });
        await page.waitForTimeout(2000);
        expect(await count()).toBe(before);
    });

    test('bad: cancelling a copy makes nothing', { tag: ['@SPECS:boards', '@GUIDE:boards'] }, async ({ browser }) => {
        const { page } = await expert(browser);
        await pickBoard(page, 'Dan');
        const before = await count();
        await more(page, 'Copy this board');
        await form(page).getByRole('button', { name: 'Cancel' }).click();
        expect(await count()).toBe(before);
    });
});

test.describe('S17 Delete this board', () => {
    const ask = page => page.locator('.rv-inline-dialog');

    test('happy: after confirming, the board is marked removed and emptied', { tag: ['@SPECS:boards', '@GUIDE:boards'] }, async ({ browser }) => {
        const { page } = await expert(browser);
        await pickBoard(page, 'Dan');
        await make(page, 'Doomed', DAN);
        const [id] = await named('Doomed');
        await more(page, 'Delete this board');
        await expect(ask(page)).toContainText('Delete "Doomed"?');
        await ask(page).getByRole('button', { name: 'Delete' }).click();
        await expect.poll(async () => (await named('Doomed'))?.[1].x, { timeout: 30_000 }).toBe(true);
        await expect.poll(async () => Object.keys(await collection(`boards/${id}/entries`)).length).toBe(0);
    });

    test('bad: Cancel keeps the board and its entries', { tag: ['@SPECS:boards', '@GUIDE:boards'] }, async ({ browser }) => {
        const { page } = await expert(browser);
        await pickBoard(page, 'Dan');
        const [id] = await make(page, 'Kept', DAN);
        const entries = await ranked(id);
        await more(page, 'Delete this board');
        await ask(page).getByRole('button', { name: 'Cancel' }).click();
        await expect(ask(page)).toHaveCount(0);
        expect((await named('Kept'))[1].x).toBeFalsy();
        expect(await ranked(id)).toBe(entries);
    });

    for (const [who, email] of [['an expert', LEAD], ['a visitor', null]]) {
        test(`bad: ${who} is not offered it on a board that is not theirs`, { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:viewer', '@GUIDE:viewer'] }, async ({ browser }) => {
            const { page } = await open(browser, { view: 'scouting', email });
            await pickBoard(page, 'Dan');
            await openMore(page);
            await expect(moreItem(page, 'Export Board CSV')).toBeVisible();
            await expect(moreItem(page, 'Delete this board')).toHaveCount(0);
        });
    }
});

test.describe('S18 Rename Board', () => {
    const ask = page => page.locator('.rv-inline-dialog');

    test('happy: the new name is stored', { tag: ['@SPECS:boards', '@GUIDE:boards'] }, async ({ browser }) => {
        const { page } = await expert(browser);
        const [id] = await make(page, 'Before');
        await more(page, 'Rename Board');
        await ask(page).locator('input').fill('After');
        await ask(page).getByRole('button', { name: 'Rename' }).click();
        await expect.poll(async () => Object.fromEntries(await boards())[id].l, { timeout: 30_000 }).toBe('After');
    });

    test('bad: a blank name cannot be saved, and Cancel keeps the old one', { tag: ['@SPECS:boards', '@GUIDE:boards'] }, async ({ browser }) => {
        const { page } = await expert(browser);
        const [id] = await make(page, 'Same');
        await more(page, 'Rename Board');
        await ask(page).locator('input').fill('   ');
        await expect(ask(page).getByRole('button', { name: 'Rename' })).toBeDisabled();
        await ask(page).getByRole('button', { name: 'Cancel' }).click();
        expect(Object.fromEntries(await boards())[id].l).toBe('Same');
    });

    test('bad: it is not offered on a board one may not change', { tag: ['@SPECS:boards', '@GUIDE:boards'] }, async ({ browser }) => {
        const { page } = await expert(browser);
        await pickBoard(page, 'Dan');
        await openMore(page);
        await expect(moreItem(page, 'Export Board CSV')).toBeVisible();
        await expect(moreItem(page, 'Rename Board')).toHaveCount(0);
    });
});

test.describe('S21 Export Board CSV', () => {
    async function exported(page) {
        const download = page.waitForEvent('download', { timeout: 60_000 });
        await more(page, 'Export Board CSV');
        return readFileSync(await (await download).path(), 'utf8').trim().split('\n');
    }

    for (const [who, email] of [['an expert', LEAD], ['a visitor', null]]) {
        test(`happy: ${who} gets every ranked player`, { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:files', '@GUIDE:files', '@SPECS:viewer', '@GUIDE:viewer'] }, async ({ browser }) => {
            const { page } = await open(browser, { view: 'scouting', email });
            await pickBoard(page, 'Dan');
            await expect(page.locator('.sg-row').first()).toBeVisible();
            const lines = await exported(page);
            expect(lines[0]).toMatch(/name/i);
            expect(lines.length - 1).toBeGreaterThanOrEqual(await ranked(DAN));
        });
    }

    test('bad: a name a spreadsheet would run as a formula is not left as one', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:files', '@GUIDE:files'] }, async ({ browser }) => {
        const [id, p] = Object.entries(await collection('players')).find(([, p]) => p.n === 'Fernando Mendoza');
        await put(`players/${id}`, { ...p, n: '=1+1' });
        const { page } = await expert(browser);
        await pickBoard(page, 'Dan');
        await expect(page.locator('.sg-row', { hasText: '=1+1' }).first()).toBeVisible({ timeout: 30_000 });
        const lines = await exported(page);
        const line = lines.find(l => l.includes('1+1'));
        expect(line).toBeTruthy();
        expect(line).not.toMatch(/(^|,)"?=/);
    });
    test('bad: a board with nobody ranked still exports a readable file', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:files', '@GUIDE:files'] }, async ({ browser }) => {
        const { page } = await expert(browser);
        await make(page, 'Bare');
        const lines = await exported(page);
        expect(lines[0]).toMatch(/name/i);
    });
});
