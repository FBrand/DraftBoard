/** The Settings window: rows S23a–i of tests/golive/INVENTORY.md. */
import { put, collection } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';
import { more } from '../../support/header';

const ME = 'second@example.com';
const OTHER = 'lead@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const window_ = page => page.locator('.app-settings');
const field = (page, title) => window_(page).locator('.settings-field', { has: page.locator(`.settings-label:text-is("${title}")`) })
    .locator('input, textarea').first();
const settings = async (page) => {
    await more(page, 'Settings');
    await expect(window_(page)).toBeVisible();
};
const save = async (page) => {
    await window_(page).getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForTimeout(3000);
};

async function expert(browser, email = ME) {
    await put('settings/show', { s: await season() });
    const it = await open(browser, { view: 'scouting', email });
    await it.page.setViewportSize({ width: 1600, height: 1600 });
    await it.page.waitForTimeout(3000);
    return it;
}
async function reread(page, email = ME) {
    await page.reload();
    await loaded(page, email);
    await page.waitForTimeout(3000);
    await settings(page);
}

const FIELDS = [
    ['Team', 'DEN'],
    ['Picks per round', '30, 30'],
    ['Who can fill whose slot', 'QB/WR'],
    ['Positional value', 'WR, QB, EDGE'],
    ['Draft board columns', 'WR, QB, RB'],
    ['Athletic Matrix link', 'https://example.com/matrix'],
];
const flat = text => text.replace(/\s/g, '').toUpperCase();

for (const [title, value] of FIELDS) {
    test.describe(title, () => {
        test('happy: saved, and still there after a reload', { tag: ['@SPECS:settings', '@GUIDE:settings'] }, async ({ browser }) => {
            const { page } = await expert(browser);
            await settings(page);
            await field(page, title).fill(value);
            await save(page);
            await reread(page);
            expect(flat(await field(page, title).inputValue())).toContain(flat(value));
        });
        test('bad: Cancel keeps what was there', { tag: ['@SPECS:settings', '@GUIDE:settings'] }, async ({ browser }) => {
            const { page } = await expert(browser);
            await settings(page);
            const was = await field(page, title).inputValue();
            await field(page, title).fill(value);
            await window_(page).getByRole('button', { name: 'Cancel' }).click();
            await reread(page);
            expect(await field(page, title).inputValue()).toBe(was);
        });
    });
}

for (const [title, typed] of [['Picks per round', 'abc'], ['Picks per round', '0, -5'], ['Positional value', ',,,'], ['Draft board columns', ',,,'],
    ['Who can fill whose slot', 'nonsense'], ['Athletic Matrix link', 'javascript:alert(1)']]) {
    test(`bad: "${typed}" as ${title} is not stored, and every screen still opens`, { tag: ['@SPECS:settings', '@GUIDE:settings'] }, async ({ browser }) => {
        const { page } = await expert(browser);
        const broken = [];
        page.on('pageerror', e => broken.push(String(e).slice(0, 200)));
        await settings(page);
        await field(page, title).fill(typed);
        await save(page);
        for (const view of ['draft', 'scouting', 'roster', 'fa', 'udfa']) {
            await page.goto(`/?view=${view}`);
            await loaded(page, ME);
            await page.waitForTimeout(2000);
        }
        expect(broken).toEqual([]);
        await page.goto('/?view=scouting');
        await reread(page);
        expect(await field(page, title).inputValue()).not.toBe(typed);
    });
}

/* Save writes the whole window: what it was opened with, too. */
for (const [title, value] of FIELDS.filter(([t]) => t !== 'Team')) {
    test(`bad: ${title} changed by another expert while my window is open survives my Save of something else`, { tag: ['@SPECS:settings', '@GUIDE:settings'] }, async ({ browser }) => {
        const mine = await expert(browser);
        const theirs = await expert(browser, OTHER);
        await settings(mine.page);
        await settings(theirs.page);
        await field(theirs.page, title).fill(value);
        await save(theirs.page);
        await field(mine.page, 'Team').fill('DEN');
        await save(mine.page);
        await reread(theirs.page, OTHER);
        expect(flat(await field(theirs.page, title).inputValue())).toContain(flat(value));
    });
}

for (const [title, value] of [['Positional value', 'WR, QB, EDGE'], ['Draft board columns', 'WR, QB, RB']]) {
    test(`happy: ${title} saved by one expert is in another's window on a page that was already open`, { tag: ['@SPECS:settings', '@GUIDE:settings'] }, async ({ browser }) => {
        const mine = await expert(browser);
        const theirs = await expert(browser, OTHER);
        await settings(mine.page);
        await field(mine.page, title).fill(value);
        await save(mine.page);
        await theirs.page.waitForTimeout(5000);
        await settings(theirs.page);
        expect(flat(await field(theirs.page, title).inputValue())).toContain(flat(value));
    });
}

/* The line-up table: a tick is a setting like any other. */
const tick = page => window_(page).getByLabel('OT at C', { exact: true });
test('happy: a line-up tick is saved and still there after a reload', { tag: ['@SPECS:settings', '@GUIDE:settings'] }, async ({ browser }) => {
    const { page } = await expert(browser);
    await settings(page);
    const was = await tick(page).isChecked();
    await tick(page).click();
    await save(page);
    await reread(page);
    expect(await tick(page).isChecked()).toBe(!was);
});
test('bad: Cancel keeps the line-up', { tag: ['@SPECS:settings', '@GUIDE:settings'] }, async ({ browser }) => {
    const { page } = await expert(browser);
    await settings(page);
    const was = await tick(page).isChecked();
    await tick(page).click();
    await window_(page).getByRole('button', { name: 'Cancel' }).click();
    await reread(page);
    expect(await tick(page).isChecked()).toBe(was);
});
test('bad: a special-teams name cannot be added to the line-up, and it says why', { tag: ['@SPECS:settings', '@GUIDE:settings'] }, async ({ browser }) => {
    const { page } = await expert(browser);
    await settings(page);
    const add = window_(page).locator('.lineup').locator('input[type=text]').first();
    await add.fill('k');
    await add.press('Enter');
    await expect(window_(page).locator('.lineup').first()).toContainText('K is special teams');
    await expect(window_(page).getByLabel('K at C', { exact: true })).toHaveCount(0);
});
test('bad: a line-up tick set by another expert while my window is open survives my Save of something else', { tag: ['@SPECS:settings', '@GUIDE:settings'] }, async ({ browser }) => {
    const mine = await expert(browser);
    const theirs = await expert(browser, OTHER);
    await settings(mine.page);
    await settings(theirs.page);
    const was = await tick(theirs.page).isChecked();
    await tick(theirs.page).click();
    await save(theirs.page);
    await field(mine.page, 'Team').fill('DEN');
    await save(mine.page);
    await reread(theirs.page, OTHER);
    expect(await tick(theirs.page).isChecked()).toBe(!was);
});

test('S23b happy: the administrator sets the app team and an expert who chose none starts with it', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in', '@SPECS:settings', '@GUIDE:settings'] }, async ({ browser }) => {
    await put('admins/boss@example.com', { addedBy: 'test-harness' });
    const boss = await expert(browser, 'boss@example.com');
    await settings(boss.page);
    await field(boss.page, 'App team').fill('DEN');
    await save(boss.page);
    const other = await expert(browser, OTHER);
    await settings(other.page);
    await expect(field(other.page, 'Team')).toHaveValue('DEN', { timeout: 30_000 });
});
test('S23b bad: an expert who is no administrator is offered no app team', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in', '@SPECS:settings', '@GUIDE:settings'] }, async ({ browser }) => {
    const { page } = await expert(browser);
    await settings(page);
    await expect(window_(page).locator('.app-team')).toHaveCount(0);
});
test('S23b bad: cancelled, the app team stays', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in', '@SPECS:settings', '@GUIDE:settings'] }, async ({ browser }) => {
    await put('admins/boss@example.com', { addedBy: 'test-harness' });
    const { page } = await expert(browser, 'boss@example.com');
    await settings(page);
    const was = await field(page, 'App team').inputValue();
    await field(page, 'App team').fill('DEN');
    await window_(page).getByRole('button', { name: 'Cancel', exact: true }).click();
    await reread(page, 'boss@example.com');
    await expect(field(page, 'App team')).toHaveValue(was);
});

for (const [title, typed, button, nth] of [
    ['Who can fill whose slot', 'QB/WR', 'Reset to the shipped pairs', 0],
    ['Positional value', 'WR, QB, EDGE', 'Reset to the shipped order', 0],
    ['Draft board columns', 'WR, QB, RB', 'Reset to the shipped order', 1],
]) {
    test(`S23i happy: ${title} reset to what was shipped, saved and kept`, { tag: ['@SPECS:undo', '@GUIDE:undo', '@SPECS:settings', '@GUIDE:settings'] }, async ({ browser }) => {
        const { page } = await expert(browser);
        await settings(page);
        const shipped = flat(await field(page, title).inputValue());
        await field(page, title).fill(typed);
        await save(page);
        await reread(page);
        await window_(page).getByRole('button', { name: button }).nth(nth).click();
        await save(page);
        await reread(page);
        expect(flat(await field(page, title).inputValue())).toBe(shipped);
    });
    test(`S23i bad: ${title} reset and then cancelled stays as it was`, { tag: ['@SPECS:undo', '@GUIDE:undo', '@SPECS:settings', '@GUIDE:settings'] }, async ({ browser }) => {
        const { page } = await expert(browser);
        await settings(page);
        await field(page, title).fill(typed);
        await save(page);
        await reread(page);
        const mine = await field(page, title).inputValue();
        await window_(page).getByRole('button', { name: button }).nth(nth).click();
        await window_(page).getByRole('button', { name: 'Cancel', exact: true }).click();
        await reread(page);
        await expect(field(page, title)).toHaveValue(mine);
    });
    test(`S23i bad: ${title} reset and not saved writes nothing`, { tag: ['@SPECS:undo', '@GUIDE:undo', '@SPECS:settings', '@GUIDE:settings'] }, async ({ browser }) => {
        const { page } = await expert(browser);
        await settings(page);
        await field(page, title).fill(typed);
        await save(page);
        await reread(page);
        const before = JSON.stringify(await collection('settings'));
        await window_(page).getByRole('button', { name: button }).nth(nth).click();
        await page.waitForTimeout(2000);
        expect(JSON.stringify(await collection('settings'))).toBe(before);
    });
}
