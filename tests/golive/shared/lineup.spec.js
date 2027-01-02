/** Settings: adding and removing a line-up name, resetting the table, and the app-wide team under two hands. */
import { collection, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';
import { more } from '../../support/header';

const ME = 'second@example.com';
const OTHER = 'lead@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const T = (...g) => g.flatMap(x => [`@SPECS:${x}`, `@GUIDE:${x}`]);
const box = page => page.locator('.app-settings');
const name = page => box(page).getByPlaceholder('Another name').first();
const addButton = page => box(page).locator('.lineup-add button').first();
const at = (page, who) => box(page).getByLabel(`${who} at C`, { exact: true });
const team = page => box(page).locator('.settings-field', { has: page.locator('.settings-label:text-is("Team")') }).locator('input, select').first();

async function settings(page) {
    await more(page, 'Settings');
    await expect(box(page)).toBeVisible();
}
async function expert(browser, email = ME) {
    await put('settings/show', { s: await season() });
    const { page } = await open(browser, { view: 'scouting', email });
    await page.setViewportSize({ width: 1600, height: 1600 });
    await page.waitForTimeout(3000);
    await settings(page);
    return page;
}
const save = async page => {
    await box(page).getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForTimeout(3000);
};
const reread = async (page, email = ME) => {
    await page.reload();
    await loaded(page, email);
    await page.waitForTimeout(3000);
    await settings(page);
};
const add = async (page, who) => {
    await name(page).fill(who);
    await addButton(page).click();
};

test.describe('S23j a line-up name of one\'s own', () => {
    test('happy: added with "Add", saved, ticked and there after a reload', { tag: T('settings') }, async ({ browser }) => {
        const page = await expert(browser);
        await add(page, 'Golive');
        await expect(at(page, 'GOLIVE')).toBeVisible();
        await at(page, 'GOLIVE').check();
        await save(page);
        await reread(page);
        await expect(at(page, 'GOLIVE')).toBeChecked();
    });
    test('bad: the same name a second time makes no second row', { tag: T('settings') }, async ({ browser }) => {
        const page = await expert(browser);
        await add(page, 'Golive');
        await add(page, 'Golive');
        await expect(at(page, 'GOLIVE')).toHaveCount(1);
    });
    test('bad: with nothing typed there is nothing to press', { tag: T('settings') }, async ({ browser }) => {
        const page = await expert(browser);
        await expect(addButton(page)).toBeDisabled();
        await name(page).fill('   ');
        await expect(addButton(page)).toBeDisabled();
    });
});

test.describe('S23k take a line-up name away', () => {
    const remove = (page, who) => box(page).getByRole('button', { name: `Remove ${who}` });
    const kept = async browser => {
        const page = await expert(browser);
        await add(page, 'Golive');
        await save(page);
        await reread(page);
        return page;
    };
    test('happy: gone after Save and a reload', { tag: T('settings') }, async ({ browser }) => {
        const page = await kept(browser);
        await remove(page, 'GOLIVE').first().click();
        await save(page);
        await reread(page);
        await expect(at(page, 'GOLIVE')).toHaveCount(0);
    });
    test('bad: Cancel keeps it', { tag: T('settings') }, async ({ browser }) => {
        const page = await kept(browser);
        await remove(page, 'GOLIVE').first().click();
        await box(page).getByRole('button', { name: 'Cancel' }).click();
        await reread(page);
        await expect(at(page, 'GOLIVE')).toHaveCount(1);
    });
    test('bad: a shipped name cannot be taken away', { tag: T('settings') }, async ({ browser }) => {
        const page = await expert(browser);
        await expect(remove(page, 'OT')).toHaveCount(0);
    });
});

test.describe('S23l reset the line-up to the shipped table', () => {
    const reset = page => box(page).getByRole('button', { name: 'Reset to the shipped table' });
    const changed = async browser => {
        const page = await expert(browser);
        const was = await at(page, 'OT').isChecked();
        await at(page, 'OT').click();
        await save(page);
        await reread(page);
        return { page, was };
    };
    test('happy: the shipped ticks are back, saved and kept', { tag: T('settings', 'undo') }, async ({ browser }) => {
        const { page, was } = await changed(browser);
        await reset(page).click();
        await save(page);
        await reread(page);
        expect(await at(page, 'OT').isChecked()).toBe(was);
    });
    test('bad: reset and then cancelled stays as it was', { tag: T('settings', 'undo') }, async ({ browser }) => {
        const { page, was } = await changed(browser);
        await reset(page).click();
        await box(page).getByRole('button', { name: 'Cancel' }).click();
        await reread(page);
        expect(await at(page, 'OT').isChecked()).toBe(!was);
    });
    test('bad: reset alone writes nothing', { tag: T('settings', 'undo') }, async ({ browser }) => {
        const { page } = await changed(browser);
        const before = JSON.stringify(await collection('settings'));
        await reset(page).click();
        await page.waitForTimeout(2000);
        expect(JSON.stringify(await collection('settings'))).toBe(before);
    });
});

test.describe('S23a team under two hands', () => {
    test('bad: changed by another expert while my window is open, it survives my Save of something else', { tag: T('settings') }, async ({ browser }) => {
        const mine = await expert(browser);
        const theirs = await expert(browser, OTHER);
        await team(theirs).fill('DEN');
        await save(theirs);
        await mine.waitForTimeout(5000);
        await at(mine, 'OT').click();
        await save(mine);
        await reread(theirs, OTHER);
        await expect(team(theirs)).toHaveValue('DEN');
    });
});
