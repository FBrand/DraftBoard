import { test, expect } from '@playwright/test';
import { openWarm } from './helpers';
import { inStore } from '../support/kept';

test('submitting Add Players adds each player, with a record of his own', async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await openWarm(page, 'scouting');
    await page.waitForSelector('.sg-row', { timeout: 30_000 });
    await page.getByRole('button', { name: '+ Add Players' }).click();
    const modal = page.locator('.add-prospects');
    for (const [i, name] of ['Aldo Quimby', 'Brice Harrowgate'].entries()) {
        await modal.getByPlaceholder('Player name').nth(i).fill(name);
        await modal.getByPlaceholder('e.g. EDGE').nth(i).fill('QB');
        await modal.getByPlaceholder('e.g. EDGE').nth(i).press('Enter');
        // Focus moves to the next row a frame later; typing before it lands there.
        await expect(modal.getByPlaceholder('Player name').nth(i + 1)).toBeFocused();
    }
    await modal.getByRole('button', { name: /^Review/ }).click();
    await modal.getByRole('button', { name: /to board$/ }).click();
    await expect(modal).toBeHidden({ timeout: 20_000 });

    await expect.poll(() => inStore(page, () => Object.values(JSON.parse(localStorage.getItem('db_players')))
        .filter(p => ['Aldo Quimby', 'Brice Harrowgate'].includes(p.n)).length), { timeout: 20_000 }).toBe(2);
    expect(errors).toEqual([]);
});
