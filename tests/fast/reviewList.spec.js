import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';

/** The review is one list: what needs a decision first, then the rest; the heading counts. */
test('problems come first, the heading counts them down, and a row stays where it is', async ({ page }) => {
    await openWarm(page, 'scouting', { full: true });
    await page.getByRole('button', { name: '+ Add Players' }).click();
    const modal = page.locator('.add-prospects');
    const names = modal.getByPlaceholder('Player name');
    await names.nth(0).fill('Nobody Atall');
    // A known name with nothing else: somebody has to say who is meant.
    await names.nth(1).fill('Fernando Mendoza');
    await modal.getByRole('button', { name: /^Review/ }).click();

    const rows = modal.locator('.ap-item');
    await expect(modal.locator('h2')).toContainText('1 problem');
    await expect(rows).toHaveCount(2);
    await expect(rows.first().getByLabel('Player Name')).toHaveValue('Fernando Mendoza');
    await expect(rows.first()).toHaveClass(/blocked/);
    await expect(rows.last()).not.toHaveClass(/blocked/);
    await page.screenshot({ path: `dist-fast/review-${test.info().project.name}.png` });

    await rows.first().locator('.review-candidate .up-match', { hasText: 'Fernando Mendoza' }).click();
    await expect(modal.locator('h2')).toContainText('All clear');
    await expect(rows.first()).not.toHaveClass(/blocked/);
    await expect(rows.first().getByLabel('Player Name')).toHaveValue('Fernando Mendoza');
});
