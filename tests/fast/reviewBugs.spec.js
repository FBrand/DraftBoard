import { readFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { expect, openWarm, openCold, gotoTab } from './helpers';
import { more, pickBoard, showing } from '../support/header';
import { draftAlone, ownPicks } from '../support/ownDraft';

/** Found by the code review of 26 December. */
test('with another team set, its picks are its own, after a reload too', async ({ page }) => {
    test.skip(page.viewportSize().width < 800, 'the player list is off-canvas on a phone');
    await openWarm(page, 'draft');
    await page.evaluate(() => localStorage.setItem('session_team_v1', 'DAL'));
    await page.reload();
    const headline = page.locator('.pick-info:visible').first();
    await expect(headline).toContainText('DRAFT COMPLETE', { timeout: 30_000 });
    await draftAlone(page);
    await more(page, /Reset Draft/);
    await page.getByRole('button', { name: 'Reset draft', exact: true }).click();
    await expect(headline).toContainText('#1');
    await more(page, /Update Our Picks/);
    await page.locator('.modal-content textarea').fill('1');
    await page.getByRole('button', { name: 'Save Changes' }).click();

    const first = page.locator('.left-panel .player-card').first();
    const name = (await first.locator('.player-name').innerText()).trim();
    await first.click();
    await expect(page.locator('.bottom-panel .bp-pick', { hasText: name })).toBeVisible();
    await expect.poll(async () => (await ownPicks(page)).find(p => p.name === name)?.team).toBe('DAL');
    await page.reload();
    await expect(page.locator('.bottom-panel .bp-pick', { hasText: name })).toBeVisible({ timeout: 30_000 });
});

test('a row deleted in free agency leaves its players in the cut panel', async ({ page }) => {
    await openWarm(page, 'fa');
    const cuts = page.locator('.roster-cuts-label');
    await expect(page.locator('.rv-slot.filled').first()).toBeVisible();
    const before = Number((await cuts.innerText()).match(/\d+/)[0]);
    await page.locator('.rv-delete-pos').first().click();
    await expect.poll(async () => Number((await cuts.innerText()).match(/\d+/)[0])).toBeGreaterThan(before);
});

test('a signing with no club is not counted as ours', async ({ page }) => {
    // The preloaded state has signed everybody; a first load has not.
    await openCold(page);
    await gotoTab(page, 'draft');
    await draftAlone(page);
    await gotoTab(page, 'udfa');
    const counted = page.locator('.roster-counter-value').first();
    await expect(page.locator('.center-board-container .player-card').first()).toBeVisible({ timeout: 30_000 });
    const before = await counted.innerText();
    await page.locator('.center-board-container .player-card').first().click();
    await page.getByRole('button', { name: 'Sign · No Team' }).click();
    await expect(page.locator('.modal-overlay')).toHaveCount(0);
    await page.waitForTimeout(500);
    await expect(counted).toHaveText(before);
});

test('the picks column ends where the rounds do', async ({ page }) => {
    await openWarm(page, 'draft');
    await gotoTab(page, 'draft');
    await expect(page.locator('.tracker-pick')).toHaveCount(257, { timeout: 30_000 });
});

test('the board CSV carries the remarks of players not opened since the page loaded', async ({ page }) => {
    test.skip(page.viewportSize().width < 800, 'on a phone the card covers the list');
    await openWarm(page, 'scouting');
    const panel = page.locator('.side-panel.right-panel');
    for (const [row, text] of [[0, 'First mans note'], [1, 'Second mans note']]) {
        await page.locator('.sg-row').nth(row).click();
        const box = panel.locator('.scouting-list-add').first();
        await box.locator('input').fill(text);
        await box.locator('button').click();
        await expect(panel.getByText(text)).toBeVisible();
    }
    await page.reload();
    await expect(panel.getByText('Second mans note')).toBeVisible({ timeout: 30_000 });
    const download = page.waitForEvent('download');
    await page.locator('.top-panel .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: /Export Board CSV/i }).click();
    const text = readFileSync(await (await download).path(), 'utf8');
    expect(text).toContain('Second mans note');
    expect(text).toContain('First mans note');
});

test('choosing another board on the Draft changes it without reloading the page', async ({ page }) => {
    test.skip(page.viewportSize().width < 800, 'the board choice is elsewhere on a phone');
    await openWarm(page, 'draft');
    await page.evaluate(() => { window.__sameLoad = true; });

    await pickBoard(page, 'Dan');

    await showing(page, 'Dan');
    await expect(page).toHaveURL(/board=dan/);
    expect(await page.evaluate(() => window.__sameLoad)).toBe(true);
    await page.goBack();
    await showing(page, 'Consensus');
});
