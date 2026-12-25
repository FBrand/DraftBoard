import { test, expect, open } from './harness';

/** Official can be chosen and stays chosen, whoever is looking. */
for (const [view, label] of [['roster', 'Whose roster'], ['fa', 'Whose free agency']]) {
    for (const email of [null, 'looker@example.com']) {
        test(`${view}: official can be looked at by ${email ? 'an expert' : 'a visitor'}`, async ({ browser }) => {
            const { page } = await open(browser, { view, email });
            const whose = page.getByRole('combobox', { name: label });
            await expect(whose.locator('option', { hasText: 'Official' })).toHaveCount(1, { timeout: 30_000 });
            // Nothing lies over it at an ordinary window width.
            for (const width of [1024, 1280, 1440]) {
                await page.setViewportSize({ width, height: 800 });
                await whose.click({ trial: true, timeout: 5000 });
                await expect(whose).toBeInViewport();
            }
            await page.setViewportSize({ width: 1280, height: 800 });
            await page.screenshot({ path: `dist-fast/head-${view}-${email ? 'expert' : 'visitor'}.png` });
            await whose.selectOption('official');
            await expect(page.locator('.official-bar')).toContainText('cannot be changed here', { timeout: 30_000 });
            await page.waitForTimeout(3000);
            await expect(whose).toHaveValue('official');
            await expect(page.locator('.rv-slot.filled').first()).toBeVisible();
        });
    }
}
