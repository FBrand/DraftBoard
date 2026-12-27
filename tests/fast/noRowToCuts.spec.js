import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';

/** A position no row takes puts the player in the cut panel, and says why on screen (SPEC §4). The other texts: tests/unit/chartEdits.test.js. */
for (const [view, open, submit] of [
    ['roster', '+ Sign Player', 'Sign FA'],
]) {
    test(`${view}: a position no row takes lands in the cut panel`, async ({ page }) => {
        await openWarm(page, view);
        await page.waitForSelector('.roster-grid', { timeout: 45_000 });
        await page.locator('button', { hasText: open }).first().click();
        const form = page.locator('.modal-content');
        await form.getByLabel('Player Name').fill('Gary Gunner');
        await form.getByLabel('Position', { exact: true }).fill('GUNNER');
        await form.getByRole('button', { name: submit }).last().click();

        await expect(form).toHaveCount(0);
        await expect(page.locator('.roster-cuts')).toContainText('Gary Gunner');
        await expect(page.getByText(/in the cut panel: no depth-chart row takes GUNNER/)).toBeVisible();
    });
}
