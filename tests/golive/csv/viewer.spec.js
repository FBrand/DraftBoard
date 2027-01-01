/**
 * The visitor on the CSV build (SPEC §12.0: the files are read-only, "what a visitor changes stays in their
 * browser"). For each action: it works and is there after a reload, another visitor sees the files as they
 * are, and a later change to the files still reaches them.
 */
import { test, expect } from '@playwright/test';
import { example, serve, open, loaded } from '../../csv/helpers';
import { more } from '../../support/header';
import { dragTo } from '../../fast/helpers';

const grid = page => page.locator('.roster-grid').first();
const filled = page => grid(page).locator('.rv-slot.filled');
const cuts = page => page.locator('.roster-cuts').first();
const onScreen = page => page.locator('.roster-body').innerText();
const undo = page => page.getByRole('button', { name: 'Undo', exact: true });
const rows = page => page.locator('.scouting-rank-list .scouting-rank-row');
const names = async (page, n = 6) => (await rows(page).locator('.player-name').allInnerTexts()).slice(0, n).map(t => t.trim());
const card = page => page.locator('.right-panel:visible').last();
const tags = page => card(page).locator('.scouting-tag-btn');
const active = page => card(page).locator('.scouting-tag-btn.active');

async function visit(page, view, files = example()) {
    await page.setViewportSize({ width: 2400, height: 2400 });
    await serve(page, files);
    await open(page, view);
}
async function again(page) {
    await page.reload();
    await loaded(page);
    await page.waitForTimeout(3000);
}
/** The files with a name replaced, from the next load on. */
async function publish(page, from, to) {
    const files = Object.fromEntries(Object.entries(example()).map(([path, text]) => [path, text.replaceAll(from, to)]));
    expect(Object.values(files).join()).not.toBe(Object.values(example()).join());
    await page.unroute('**/data/**');
    await serve(page, files);
}
async function another(browser, view) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await visit(page, view);
    return page;
}

for (const [view, title, resetName, opener, act] of [
    ['roster', 'Roster', 'Reset Roster', '+ Sign Player', 'Sign FA'],
    ['fa', 'Free Agency', 'Reset Free Agency', '+ Add Candidate', 'Add as FA Target'],
]) {
    test.describe(`visitor, ${title}`, () => {
        async function chart(page) {
            await visit(page, view);
            await expect(filled(page).first()).toBeVisible({ timeout: 45_000 });
            await page.waitForTimeout(3000);
            return onScreen(page);
        }
        const slotName = async (page, n) => (await filled(page).nth(n).locator('.rv-slot-name').innerText()).split('\n').at(-1).trim();
        const cutOne = async (page) => {
            const name = await slotName(page, 0);
            await dragTo(page, filled(page).first(), cuts(page));
            await expect(cuts(page)).toContainText(name);
            await page.waitForTimeout(2000);
        };
        async function ownOnly(page, browser, was) {
            const now = await onScreen(page);
            expect(now).not.toBe(was);
            await again(page);
            expect(await onScreen(page)).toBe(now);
            const other = await another(browser, view);
            await expect(filled(other).first()).toBeVisible({ timeout: 45_000 });
            await other.waitForTimeout(3000);
            expect(await onScreen(other)).toBe(was);
            await other.context().close();
        }

        test('F3 happy: a drag to the Cut Panel is kept and is one\'s own', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:csv', '@GUIDE:csv', '@SPECS:chart-drag', '@GUIDE:chart-drag'] }, async ({ page, browser }) => {
            const was = await chart(page);
            await cutOne(page);
            await ownOnly(page, browser, was);
        });
        test('F4 happy: a spot added to a row is kept', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:csv', '@GUIDE:csv', '@SPECS:chart-rows', '@GUIDE:chart-rows'] }, async ({ page }) => {
            await chart(page);
            const spots = () => grid(page).locator('.rv-slot').count();
            const before = await spots();
            await page.locator('.rv-pos-ctrl').first().getByRole('button', { name: '+' }).click();
            await expect.poll(spots).toBeGreaterThan(before);
            const now = await spots();
            await again(page);
            expect(await spots()).toBe(now);
        });
        test('F2 happy: a signed player is kept and is one\'s own', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:csv', '@GUIDE:csv'] }, async ({ page, browser }) => {
            const was = await chart(page);
            await page.locator('button', { hasText: opener }).first().click();
            const modal = page.locator('.modal-content');
            await modal.getByLabel('Player Name').fill('Gary Gunner');
            await modal.getByLabel('Position', { exact: true }).fill('WR');
            await modal.getByRole('button', { name: act, exact: true }).click();
            await expect(page.locator('.roster-body')).toContainText('Gunner');
            await page.waitForTimeout(2000);
            await ownOnly(page, browser, was);
        });
        test('F5 happy: Undo takes a drag back, kept after a reload', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:csv', '@GUIDE:csv', '@SPECS:chart-rows', '@GUIDE:chart-rows', '@SPECS:undo', '@GUIDE:undo'] }, async ({ page }) => {
            const was = await chart(page);
            await cutOne(page);
            await undo(page).click();
            await expect.poll(() => onScreen(page)).toBe(was);
            await again(page);
            expect(await onScreen(page)).toBe(was);
        });
        test('F5 bad: with nothing done there is nothing to undo, also after a reload', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:csv', '@GUIDE:csv', '@SPECS:chart-rows', '@GUIDE:chart-rows', '@SPECS:undo', '@GUIDE:undo'] }, async ({ page }) => {
            await chart(page);
            await expect(undo(page)).toBeDisabled();
            await cutOne(page);
            await again(page);
            await expect(undo(page)).toBeDisabled();
        });
        test('F11 bad: cancelling the reset keeps the changes', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:csv', '@GUIDE:csv', '@SPECS:chart-versions', '@GUIDE:chart-versions', '@SPECS:undo', '@GUIDE:undo'] }, async ({ page }) => {
            await chart(page);
            await cutOne(page);
            const now = await onScreen(page);
            await more(page, resetName);
            await page.locator('.modal-content').getByRole('button', { name: 'Cancel' }).click();
            await page.waitForTimeout(2000);
            expect(await onScreen(page)).toBe(now);
        });
        test('F3 bad: after one\'s own change, a player renamed in the files is renamed here too', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:csv', '@GUIDE:csv', '@SPECS:boards', '@GUIDE:boards', '@SPECS:chart-drag', '@GUIDE:chart-drag'] }, async ({ page }) => {
            await chart(page);
            await cutOne(page);
            const name = await slotName(page, 1);
            await publish(page, name, 'Byfiles');
            await again(page);
            await expect(grid(page)).toContainText('Byfiles', { timeout: 30_000 });
        });
    });
}

test.describe('visitor, Scouting', () => {
    const open1 = async (page, name) => {
        await page.waitForTimeout(1500);
        if (!await card(page).filter({ hasText: name.split(' ').at(-1) }).count()) {
            await rows(page).filter({ hasText: name }).first().locator('.scouting-rank-card').click();
        }
        await expect(card(page)).toContainText(name.split(' ').at(-1));
    };
    async function published(page) {
        await visit(page, 'scouting');
        await expect(rows(page).first()).toBeVisible({ timeout: 45_000 });
        await page.waitForTimeout(2000);
    }
    async function mine(page) {
        await published(page);
        await more(page, 'Copy this board');
        await page.getByLabel('Board Name').fill('Mine');
        await page.getByRole('button', { name: 'Create Board', exact: true }).click();
        await expect(page.locator('.new-board')).toHaveCount(0, { timeout: 30_000 });
        await expect(rows(page).first()).toBeVisible({ timeout: 45_000 });
        await page.waitForTimeout(2000);
    }
    const onMine = page => expect(page.getByRole('group', { name: 'Board', exact: true })).toContainText('Mine');
    const rename = async (page, to) => {
        await card(page).getByRole('button', { name: 'Edit name, position and school' }).click();
        await card(page).getByLabel('Name', { exact: true }).fill(to);
        await card(page).getByRole('button', { name: 'Save', exact: true }).click();
    };

    test('S4 bad: on the published board a drag changes nothing', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:csv', '@GUIDE:csv', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ page }) => {
        await published(page);
        const before = await names(page);
        await dragTo(page, rows(page).nth(2), rows(page).nth(0));
        await page.waitForTimeout(3000);
        expect(await names(page)).toEqual(before);
    });
    test('S6 bad: on the published board no tag is offered', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:csv', '@GUIDE:csv', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ page }) => {
        await published(page);
        const [first] = await names(page, 1);
        await open1(page, first);
        await expect(tags(page)).toHaveCount(0);
    });
    test('S16 happy: a copy is there after a reload and nobody else has it', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:csv', '@GUIDE:csv', '@SPECS:boards', '@GUIDE:boards'] }, async ({ page, browser }) => {
        await mine(page);
        const before = await names(page);
        await again(page);
        await onMine(page);
        expect(await names(page)).toEqual(before);
        const other = await another(browser, 'scouting');
        await expect(other.getByRole('group', { name: 'Board', exact: true })).not.toContainText('Mine');
        await other.context().close();
    });
    test('S4 happy: a ranking on one\'s copy is kept', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:viewer', '@GUIDE:viewer', '@SPECS:csv', '@GUIDE:csv', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ page }) => {
        await mine(page);
        const before = await names(page);
        await dragTo(page, rows(page).nth(2), rows(page).nth(0));
        const want = [before[2], before[0], before[1], ...before.slice(3)];
        await expect.poll(() => names(page)).toEqual(want);
        await page.waitForTimeout(2000);
        await again(page);
        await onMine(page);
        expect(await names(page)).toEqual(want);
    });
    test('S6 happy: a tag on one\'s copy is kept', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:viewer', '@GUIDE:viewer', '@SPECS:csv', '@GUIDE:csv', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ page }) => {
        await mine(page);
        const [first] = await names(page, 1);
        await open1(page, first);
        const label = await tags(page).nth(1).innerText();
        await tags(page).nth(1).click();
        await page.waitForTimeout(2000);
        await again(page);
        await open1(page, first);
        await expect(active(page)).toHaveText(label);
    });
    test('S7 happy: a note on the published board is kept', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:csv', '@GUIDE:csv', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ page }) => {
        await published(page);
        const [first] = await names(page, 1);
        await open1(page, first);
        const field = card(page).getByPlaceholder(/^Add notes/);
        await field.fill('Seen by a visitor');
        await field.press('Enter');
        await expect(card(page)).toContainText('Seen by a visitor');
        await page.waitForTimeout(2000);
        await again(page);
        await open1(page, first);
        await expect(card(page)).toContainText('Seen by a visitor');
    });
    test('S8 happy: a corrected name on one\'s copy is kept', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:viewer', '@GUIDE:viewer', '@SPECS:csv', '@GUIDE:csv', '@SPECS:player-card', '@GUIDE:player-card'] }, async ({ page }) => {
        await mine(page);
        const [first] = await names(page, 1);
        await open1(page, first);
        await rename(page, 'Myown Spelling');
        await expect(rows(page).first()).toContainText('Spelling');
        await page.waitForTimeout(2000);
        await again(page);
        await expect(rows(page).first()).toContainText('Spelling');
    });
    test('S8 bad: after one\'s own correction, a later rename in the files of another player arrives', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:csv', '@GUIDE:csv', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:boards', '@GUIDE:boards'] }, async ({ page }) => {
        await mine(page);
        const [first, second] = await names(page, 2);
        await open1(page, first);
        await rename(page, 'Myown Spelling');
        await expect(rows(page).first()).toContainText('Spelling');
        await page.waitForTimeout(2000);
        await publish(page, second, 'Renamed Byfiles');
        await again(page);
        await expect(rows(page).nth(1)).toContainText('Byfiles', { timeout: 30_000 });
        await expect(rows(page).first()).toContainText('Spelling');
    });
    test('S14 happy: Undo takes a ranking back', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:viewer', '@GUIDE:viewer', '@SPECS:csv', '@GUIDE:csv', '@SPECS:ranking', '@GUIDE:ranking', '@SPECS:undo', '@GUIDE:undo'] }, async ({ page }) => {
        await mine(page);
        const before = await names(page);
        await dragTo(page, rows(page).nth(2), rows(page).nth(0));
        await expect.poll(() => names(page)).not.toEqual(before);
        await undo(page).click();
        await expect.poll(() => names(page)).toEqual(before);
    });
});

test.describe('visitor, Settings', () => {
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
    const value = async (page, title) => {
        await settings(page);
        const found = (await field(page, title).inputValue()).replace(/\s/g, '').toUpperCase();
        await window_(page).getByRole('button', { name: 'Cancel' }).click();
        return found;
    };

    test('S23a happy: a saved team is kept', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:csv', '@GUIDE:csv', '@SPECS:settings', '@GUIDE:settings'] }, async ({ page }) => {
        await visit(page, 'scouting');
        await settings(page);
        await field(page, 'Team').fill('DEN');
        await save(page);
        await again(page);
        expect(await value(page, 'Team')).toBe('DEN');
    });
    test('S23a bad: cancelled, the team stays', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:csv', '@GUIDE:csv', '@SPECS:settings', '@GUIDE:settings'] }, async ({ page }) => {
        await visit(page, 'scouting');
        const was = await value(page, 'Team');
        await settings(page);
        await field(page, 'Team').fill('DEN');
        await window_(page).getByRole('button', { name: 'Cancel' }).click();
        await again(page);
        expect(await value(page, 'Team')).toBe(was);
    });
});
