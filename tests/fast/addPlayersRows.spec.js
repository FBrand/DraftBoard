import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';

test('the bulk form has three rows, and another as soon as the last is typed in', async ({ page }) => {
    await openWarm(page, 'scouting', { full: true });
    await page.getByRole('button', { name: '+ Add Players' }).click();
    const modal = page.locator('.add-prospects');
    const names = modal.getByPlaceholder('Player name');
    await expect(names).toHaveCount(3);
    await names.nth(1).fill('Second Man');
    await expect(names).toHaveCount(3);
    for (let i = 2; i < 30; i += 1) {
        await names.nth(i).fill(`Player ${i}`);
        await expect(names).toHaveCount(i + 2);
    }
    // A list too high for the screen scrolls, and the buttons stay on it.
    const [shown, all] = await modal.locator('.ap-entry-grid').evaluate(e => [e.clientHeight, e.scrollHeight]);
    expect(all).toBeGreaterThan(shown);
    await expect(modal.getByRole('button', { name: /^Review/ })).toBeInViewport();
    await expect(modal.locator('.ap-col-head').first()).toBeInViewport();
    await page.screenshot({ path: `dist-fast/rows-${test.info().project.name}.png` });
    await modal.getByRole('button', { name: /^Review/ }).click();
    await expect(modal.locator('.ap-item')).toHaveCount(29);
});
