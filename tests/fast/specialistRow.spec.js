import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';

/** K, P and LS are rows of the chart too: nobody is told that no row takes them. */
for (const [view, open, submit] of [
    ['fa', 'Add Candidate', 'Add as FA Target'],
    ['roster', '+ Sign Player', 'Sign FA'],
]) {
    test(`${view}: a kicker is not turned away for want of a row`, async ({ page }) => {
        await openWarm(page, view);
        await page.waitForSelector('.roster-grid', { timeout: 45_000 });
        await page.locator('button', { hasText: open }).first().click();
        const form = page.locator('.modal-content');
        await form.getByLabel('Player Name').fill('Karl Kicker');
        await form.getByLabel('Position', { exact: true }).fill('K');
        await form.getByRole('button', { name: submit }).last().click();
        await expect(form).toHaveCount(0);
        await expect(page.getByText(/Kicker/).first()).toBeVisible();
        await expect(page.getByText(/no depth-chart row takes K\b/)).toHaveCount(0);
        // The spot is taken in the shipped chart: he waits in the cut panel.
        await expect(page.locator('.roster-cuts')).toContainText('Karl Kicker');
        await expect(page.getByText(/in the cut panel: .+ has the K spot/)).toBeVisible();
    });
}
