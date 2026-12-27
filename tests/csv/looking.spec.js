/** What a visitor sees and does while only looking, or on their own work. */
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { example, loaded, open, serve } from './helpers';
import { moreItem, openMore, pickBoard, switcher } from '../support/header';
import { ownLayer, settled, tab } from '../support/viewer';

for (const [view, label] of [['roster', 'Whose roster'], ['fa', 'Whose free agency']]) {
    test(`${view}: a visitor only looking keeps following the official one, which can be chosen`, async ({ page }) => {
        await open(page, view);
        // Only looking first: nothing of it becomes their own.
        await expect(page.locator('.rv-slot-name').first()).toBeVisible();
        await page.waitForTimeout(2500);
        expect(Object.keys(await ownLayer(page, 'csv')).filter(k => k.includes('/charts/'))).toEqual([]);
        await expect(page.locator('.official-bar-state')).toContainText('Showing the official');
        const whose = switcher(page, label);
        const official = whose.getByRole('button', { name: 'Official', exact: true });
        await expect(official).toHaveCount(1);
        // Nothing lies over it at an ordinary window width.
        for (const width of [1024, 1280, 1440]) {
            await page.setViewportSize({ width, height: 800 });
            await official.click({ trial: true, timeout: 5000 });
            await expect(whose).toBeInViewport();
        }
        await page.setViewportSize({ width: 1280, height: 800 });
        await official.click();
        await expect(page.locator('.official-bar')).toContainText('cannot be changed here');
        await page.waitForTimeout(3000);
        await expect(whose.locator('.switcher-btn.active')).toHaveText('Official');
        await expect(page.locator('.rv-slot.filled').first()).toBeVisible();
    });
}

test('the switcher stays where it is from one\x27s own chart to the official one', async ({ page }) => {
    await open(page, 'roster');
    for (const [view, kind] of [['roster', 'roster'], ['fa', 'free agency']]) {
        await tab(page, view);
        const whose = switcher(page, `Whose ${kind}`);
        const official = whose.getByRole('button', { name: 'Official', exact: true });
        await expect(official).toBeVisible();
        const at = async () => { const { x, y } = await whose.boundingBox(); return { x, y }; };
        const own = await at();
        await official.click();
        await expect(page.locator('.official-bar-state')).toContainText('cannot be changed here');
        expect(await at(), kind).toEqual(own);
    }
});

test('an ordinary visit raises no alarm', async ({ page }) => {
    await open(page, 'draft');
    // Kept, because a toast that came and went is still an alarm.
    await page.evaluate(() => {
        window.alarms = [];
        const look = () => { const t = document.body.innerText.match(/Could not [^\n]{0,80}/); if (t && !window.alarms.includes(t[0])) window.alarms.push(t[0]); };
        look();
        new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    for (const view of ['fa', 'scouting', 'udfa', 'roster', 'draft']) {
        await tab(page, view);
        await page.waitForTimeout(700);
    }
    expect(await page.evaluate(() => window.alarms)).toEqual([]);
});

test('a visitor\x27s own changes survive a reload', async ({ page }) => {
    await open(page, 'scouting');
    const him = page.locator('.sg-row', { hasText: 'Fernando Mendoza' });
    const panel = page.locator('.side-panel.right-panel');
    await him.first().click();
    await expect(panel).toContainText('Fernando Mendoza');
    await panel.getByPlaceholder(/Add strength/i).fill('Seen on my own');
    await panel.getByPlaceholder(/Add strength/i).press('Enter');
    await expect(panel.getByText('Seen on my own')).toBeVisible();
    await page.waitForTimeout(500);
    await page.reload();
    await loaded(page);
    // Still selected: the address carries him.
    await expect(panel).toContainText('Fernando Mendoza');
    await expect(panel.getByText('Seen on my own')).toBeVisible();
});

test('a visitor may start a season of their own, and is not offered the show', async ({ page }) => {
    await open(page, 'draft');
    await settled(page);
    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: /Seasons/i }).click();
    await expect(page.locator('.season-modal')).toBeVisible();
    await expect(page.locator('.season-row')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Roll over' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Make it the show/i })).toHaveCount(0);
});

test('a new season does not start with last year\x27s picks', async ({ page }) => {
    const files = example();
    files['2027/boards/consensus.csv'] = files['2026/boards/consensus.csv'];
    await serve(page, files);
    await open(page, 'draft');
    await expect(page.locator('.pick-info')).toContainText('#1');
    await expect(page.locator('.our-picks-tracker')).toContainText('none left');
});

test('a visitor\x27s board export has their notes', async ({ page }) => {
    await open(page, 'scouting');
    const panel = page.locator('.side-panel.right-panel');
    for (const [row, text] of [[0, 'Seen from the stands'], [1, 'Fast off the line']]) {
        await page.locator('.sg-row').nth(row).click();
        const box = panel.locator('.scouting-list-add').first();
        await box.locator('input').fill(text);
        await box.locator('button').click();
        await expect(panel.getByText(text)).toBeVisible();
    }
    await page.reload();
    await loaded(page);
    await expect(panel.getByText('Fast off the line')).toBeVisible();
    const download = page.waitForEvent('download');
    await page.locator('.top-panel .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: /Export Board CSV/i }).click();
    const text = readFileSync(await (await download).path(), 'utf8');
    expect(text).toContain('Seen from the stands');
    expect(text).toContain('Fast off the line');
});

test('a visitor is offered no claim on a board nobody holds', async ({ page }) => {
    await open(page, 'scouting');
    await pickBoard(page, 'Dan');
    await openMore(page);
    await expect(moreItem(page, /New Board/)).toBeVisible();
    await expect(moreItem(page, /Claim This Board/)).toHaveCount(0);
});

test('a page whose data cannot be reached says so, rather than passing for empty', async ({ page }) => {
    await page.route('**/data/**', route => route.abort());
    await page.goto('/?view=roster');
    await page.waitForSelector('.view-tabbar', { timeout: 60_000 });
    await expect(page.getByText(/could not (be )?(read|load|reach)/i).first()).toBeVisible({ timeout: 30_000 });
});
