import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';

test('scouting: "Only others rated" is a working list, and rating somebody takes them off it', async ({ page }) => {
    await openWarm(page, 'scouting');
    await page.waitForSelector('.sg-row', { timeout: 45_000 });
    await page.locator('button').filter({ hasText: /^More/ }).first().click();
    await page.locator('[role="menuitem"], .app-menu-item').filter({ hasText: /New Board/i }).first().click();
    await page.locator('.modal-overlay input.text-input, [role="dialog"] input').first().fill('Fourth Analyst');
    await page.locator('button').filter({ hasText: /^Create Board$/ }).first().click();
    await expect(page.locator('.sg-row', { hasText: 'Fernando Mendoza' })).toContainText('???', { timeout: 30_000 });

    const filter = name => page.getByRole('button', { name, exact: true }).first();
    await filter('Only others rated').click();
    const him = page.locator('.sg-row', { hasText: 'Fernando Mendoza' });
    await expect(him).toHaveCount(1);
    const before = await page.locator('.sg-row').count();
    expect(before).toBeGreaterThan(10);

    await him.click();
    await page.locator('.side-panel.right-panel').getByRole('button', { name: /Like/ }).first().click();
    await expect(him).toHaveCount(0);
    await expect(page.locator('.sg-row')).toHaveCount(before - 1);

    // On a board that rates everybody the others do, there is nothing to catch up on.
    await page.getByRole('button', { name: 'Consensus', exact: true }).first().click();
    await expect(him).toHaveCount(0);
});

test('seasons: the year to roll over to is the next one, and can be changed', async ({ page }) => {
    await openWarm(page, 'scouting');
    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: /Seasons/i }).click();
    const year = page.locator('#season-year');
    await expect(year).toHaveValue('2027');
    const go = page.getByRole('button', { name: /Roll over/i });
    await expect(go).toBeEnabled();
    // Emptied, it stays empty rather than springing back to a year nobody typed.
    await year.fill('');
    await expect(year).toHaveValue('');
    await expect(go).toBeDisabled();
});
