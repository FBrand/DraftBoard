import { test, expect, open } from './harness';
import { switcher } from '../support/header';

/** Official can be chosen and stays chosen, whoever is looking. */
for (const [view, label] of [['roster', 'Whose roster'], ['fa', 'Whose free agency']]) {
    for (const email of ['looker@example.com']) {
        // X (L): stays until there is a backend with a sign-in and no database.
        test(`${view}: official can be looked at by an expert`, async ({ browser }) => {
            const { page } = await open(browser, { view, email });
            const whose = switcher(page, label);
            const official = whose.getByRole('button', { name: 'Official', exact: true });
            await expect(official).toHaveCount(1, { timeout: 30_000 });
            // Nothing lies over it at an ordinary window width.
            for (const width of [1024, 1280, 1440]) {
                await page.setViewportSize({ width, height: 800 });
                await official.click({ trial: true, timeout: 5000 });
                await expect(whose).toBeInViewport();
            }
            await page.setViewportSize({ width: 1280, height: 800 });
            await page.screenshot({ path: `dist-fast/head-${view}-expert.png` });
            await official.click();
            await expect(page.locator('.official-bar')).toContainText('cannot be changed here', { timeout: 30_000 });
            await page.waitForTimeout(3000);
            await expect(whose.locator('.switcher-btn.active')).toHaveText('Official');
            await expect(page.locator('.rv-slot.filled').first()).toBeVisible();
        });
    }
}
