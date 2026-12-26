import { test, expect } from '@playwright/test';
import { openWarm, gotoTab } from './helpers';
import { inStore } from '../support/kept';

test('an undrafted signing imported into 2027 is recorded as 2027', async ({ page }) => {
    await openWarm(page, 'scouting');
    await page.waitForSelector('.sg-row', { timeout: 30_000 });

    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: /Seasons/i }).click();
    await page.locator('#season-year').fill('2027');
    await page.getByRole('button', { name: /Roll over/i }).click();
    await page.waitForLoadState('load');
    await page.waitForSelector('.view-tabbar', { timeout: 45_000 });

    await gotoTab(page, 'roster');
    const csv = 'name,spot,arrival\nGate Rookie,WR.Z,UDFA\n';
    await page.locator('.app-menu-trigger', { hasText: 'More' }).first().click();
    await page.locator('input[type="file"][accept=".csv"]').first()
        .setInputFiles({ name: 'roster.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await page.getByRole('button', { name: 'Import', exact: true }).click();

    await expect.poll(() => inStore(page, () => Object.values(
        JSON.parse(localStorage.getItem('db_players') || '{}'),
    ).find(p => p.n === 'Gate Rookie')?.y), { timeout: 20_000 }).toBe(2027);
});
