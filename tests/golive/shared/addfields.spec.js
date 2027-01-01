/** Add Players: everything one can set on a line besides the name, and Cancel. */
import { collection, collectionGroup, put } from '../../shared/emulator.mjs';
import { test, expect, open } from '../../shared/harness';
import { ownBoard } from '../../support/header';

const ME = 'second@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const T = (...g) => g.flatMap(x => [`@SPECS:${x}`, `@GUIDE:${x}`]);
const modal = page => page.locator('.modal-content.add-prospects');
const players = async () => Object.entries(await collection('players')).filter(([, p]) => p.n === 'Golive Fields');
const everything = async () => JSON.stringify([await collection('players'), (await collectionGroup('entries')).map(e => e.fields),
    (await collectionGroup('remarks')).map(r => r.fields)]);

async function entry(browser) {
    await put('settings/show', { s: await season() });
    const { page } = await open(browser, { view: 'scouting', email: ME });
    await page.setViewportSize({ width: 1900, height: 1300 });
    await ownBoard(page);
    await page.waitForTimeout(3000);
    await page.getByRole('button', { name: '+ Add Players' }).click();
    return page;
}
const type = async page => {
    await modal(page).getByPlaceholder('Player name').first().fill('Golive Fields');
    await modal(page).getByPlaceholder(/^e\.g\. [A-Z]{1,4}$/).first().fill('QB');
    await modal(page).getByPlaceholder('e.g. Georgia').first().fill('Nowhere State');
};
async function review(browser) {
    const page = await entry(browser);
    await type(page);
    await modal(page).getByRole('button', { name: /^Review/ }).click();
    await expect(modal(page).locator('.ap-add-btn').first()).toBeVisible({ timeout: 30_000 });
    return page;
}
const add = async page => {
    await modal(page).getByRole('button', { name: /^Add \d+ to board/ }).click();
    await expect(modal(page)).toHaveCount(0, { timeout: 30_000 });
    await expect.poll(async () => (await players()).length, { timeout: 30_000 }).toBe(1);
    await page.waitForTimeout(4000);
};
const bullet = page => modal(page).locator('.ap-bullet input');

test.describe('S28 the entry lines', () => {
    test('happy: Enter in the school field goes on to the next line', { tag: T('add-players') }, async ({ browser }) => {
        const page = await entry(browser);
        await type(page);
        await modal(page).getByPlaceholder('e.g. Georgia').first().press('Enter');
        await expect(modal(page).getByPlaceholder('Player name').nth(1)).toBeFocused();
    });
    test('bad: Cancel after typing writes nothing', { tag: T('add-players') }, async ({ browser }) => {
        const page = await entry(browser);
        const before = await everything();
        await type(page);
        await modal(page).getByRole('button', { name: 'Cancel' }).click();
        await page.waitForTimeout(2000);
        expect(await everything()).toBe(before);
    });
    test('bad: opened again after Cancel the lines are empty', { tag: T('add-players') }, async ({ browser }) => {
        const page = await entry(browser);
        await type(page);
        await modal(page).getByRole('button', { name: 'Cancel' }).click();
        await page.getByRole('button', { name: '+ Add Players' }).click();
        await expect(modal(page).getByPlaceholder('Player name').first()).toHaveValue('');
    });
});

test.describe('S29 tag, numbers and remarks in the review', () => {
    test('happy: what is set there is stored with the player', { tag: T('add-players', 'ranking') }, async ({ browser }) => {
        const page = await review(browser);
        await modal(page).locator('.ap-tag-btn[title="Like"]').click();
        await modal(page).locator('.ap-num input').first().fill('7');
        await modal(page).locator('.ap-add-btn').first().click();
        await bullet(page).fill('Golive bullet');
        await add(page);
        const stored = await everything();
        expect(stored).toContain('Golive bullet');
        expect(stored).toMatch(/"like"/);
        const [[id]] = await players();
        const mine = (await collectionGroup('entries')).filter(e => e.id === id);
        expect(JSON.stringify(mine.map(e => e.fields))).toMatch(/[:"]7\b/);
    });
    test('bad: a remark taken off again is not stored', { tag: T('add-players') }, async ({ browser }) => {
        const page = await review(browser);
        await modal(page).locator('.ap-add-btn').first().click();
        await bullet(page).fill('Golive gone');
        await modal(page).locator('.ap-bullet .ap-remove').click();
        await expect(bullet(page)).toHaveCount(0);
        await add(page);
        expect(await everything()).not.toContain('Golive gone');
    });
    test('bad: a tag clicked twice is not stored, nor an empty remark', { tag: T('add-players') }, async ({ browser }) => {
        const page = await review(browser);
        const like = modal(page).locator('.ap-tag-btn[title="Like"]');
        await like.click();
        await like.click();
        await expect(like).not.toHaveClass(/active/);
        await modal(page).locator('.ap-add-btn').first().click();
        const before = (await collectionGroup('remarks')).length;
        await add(page);
        expect(await everything()).not.toMatch(/"like"[^}]*Golive Fields/);
        expect((await collectionGroup('remarks')).length).toBe(before);
    });
});
