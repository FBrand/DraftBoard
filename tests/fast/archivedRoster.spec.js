import { test } from '@playwright/test';
import { dragTo, expect, gotoTab, openWarm } from './helpers';

/** Last season's roster and free agency are a record: to look at, with nothing that changes them. */
const STAGES = [['roster', '+ Sign Player'], ['fa', '+ Add Candidate']];
const CHANGING = /Sync|Auto-Fetch|Paste|Import|Reset/;

test('last season\'s roster and free agency offer nothing that changes them', async ({ page }) => {
    // Already drawn when asked: no waiting for something to go.
    const soon = { timeout: 500 };
    const view = page.locator('.roster-view');
    const names = () => view.locator('.rv-slot-name').allTextContents();
    const button = name => view.getByRole('button', { name, exact: true });
    // Straight down: the next column is off a phone's screen, and dragging there scrolls the chart.
    const dragDown = async () => {
        const slots = view.locator('.rv-slot-name');
        const { x } = await slots.nth(0).boundingBox();
        const below = await slots.evaluateAll((all, left) => all.findIndex((e, i) => i && Math.abs(e.getBoundingClientRect().x - left) < 5), x);
        await dragTo(page, slots.nth(0), slots.nth(below));
    };
    const settle = async () => {
        await page.waitForLoadState('load');
        await page.waitForSelector('.view-tabbar', { timeout: 45_000 });
    };
    const openSeasons = async () => {
        await page.locator('.view-tabbar-actions .app-menu-trigger').click();
        await page.getByRole('menuitem', { name: /Seasons/i }).click();
        await page.waitForSelector('.season-modal', { timeout: 10_000 });
    };
    const open = async (tab) => {
        await gotoTab(page, tab);
        await expect(view.locator('.rv-slot-name').first()).toBeVisible({ timeout: 30_000 });
    };

    // A change of one's own on each, so that the chart is one's own and could take the official one.
    await openWarm(page, 'roster');
    for (const [tab] of STAGES) {
        await open(tab);
        const before = await names();
        await dragDown();
        await expect.poll(names).not.toEqual(before);
        await expect(button('Take official')).toBeVisible();
    }

    await openSeasons();
    await page.locator('#season-year').fill('2027');
    await page.getByRole('button', { name: /Roll over/i }).click();
    await settle();
    await openSeasons();
    await page.locator('.season-open').filter({ hasText: '2026' }).click();
    await settle();
    await expect(page.locator('.season-banner')).toContainText('2026');

    for (const [tab, add] of STAGES) {
        await open(tab);
        for (const name of [add, 'Undo', '+ Add Position', 'Take official', 'Fill gaps from official']) {
            await expect.soft(button(name), `${tab}: ${name}`).toHaveCount(0, soon);
        }
        await expect.soft(view.locator('.rv-delete-pos, .rv-pos-ctrl, .rv-slot-add-icon'), `${tab}: row controls`).toHaveCount(0, soon);
        await view.locator('.top-actions .app-menu-trigger').click();
        const items = page.getByRole('menuitem');
        await expect(items.filter({ hasText: /Export/ })).toHaveCount(1);
        await expect.soft(items.filter({ hasText: CHANGING }), `${tab}: menu`).toHaveCount(0, soon);
        await page.keyboard.press('Escape');
        const before = await names();
        await dragDown();
        await page.waitForTimeout(500);
        expect.soft(await names(), `${tab}: a player was dragged`).toEqual(before);
    }

    // Rolled back, it is the season worked in again.
    await openSeasons();
    await page.getByRole('button', { name: 'Roll back to 2026' }).click();
    await page.getByRole('button', { name: 'Leave 2027' }).click();
    await settle();
    for (const [tab, add] of STAGES) {
        await open(tab);
        await expect(button(add)).toBeVisible();
    }
});

test('an old season without a chart of one\'s own offers the official one only', async ({ page }) => {
    const view = page.locator('.roster-view');
    const settle = async () => {
        await page.waitForLoadState('load');
        await page.waitForSelector('.view-tabbar', { timeout: 45_000 });
    };
    const openSeasons = async () => {
        await page.locator('.view-tabbar-actions .app-menu-trigger').click();
        await page.getByRole('menuitem', { name: /Seasons/i }).click();
        await page.waitForSelector('.season-modal', { timeout: 10_000 });
    };
    // Only looking: nothing of one's own is stored.
    await openWarm(page, 'roster');
    await expect(view.locator('.rv-slot-name').first()).toBeVisible({ timeout: 30_000 });
    await openSeasons();
    await page.locator('#season-year').fill('2027');
    await page.getByRole('button', { name: /Roll over/i }).click();
    await settle();
    await openSeasons();
    await page.locator('.season-open').filter({ hasText: '2026' }).click();
    await settle();

    for (const [tab, label] of [['roster', 'Whose roster'], ['fa', 'Whose free agency']]) {
        await gotoTab(page, tab);
        const whose = page.getByRole('group', { name: label });
        await expect(whose.locator('.switcher-btn.active')).toHaveText('Official', { timeout: 30_000 });
        await expect(whose.getByRole('button', { name: 'Yours' })).toHaveCount(0);
        await expect(view.locator('.official-bar-state')).toContainText('Official');
    }
});
