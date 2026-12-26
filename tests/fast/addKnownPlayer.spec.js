import { test } from '@playwright/test';
import { expect, openWarm, gotoTab } from './helpers';
import { inStore } from '../support/kept';

/** What a board says about somebody stays, unless something else was entered. */
test('scouting: adding a player the board already has leaves his place and tag alone', async ({ page }) => {
    await openWarm(page);
    await inStore(page, () => {
        const [id] = Object.entries(JSON.parse(localStorage.getItem('db_players'))).find(([, p]) => p.n === 'Fernando Mendoza');
        Object.keys(localStorage).filter(k => /^db_boards\/.+\/entries$/.test(k)).forEach(k => {
            const all = JSON.parse(localStorage.getItem(k));
            if (all[id]) { all[id].g = 'like'; localStorage.setItem(k, JSON.stringify(all)); }
        });
    });
    await page.reload();
    await gotoTab(page, 'scouting');
    await page.waitForSelector('.sg-row', { timeout: 45_000 });
    const entries = () => inStore(page, () => {
        const [id] = Object.entries(JSON.parse(localStorage.getItem('db_players'))).find(([, p]) => p.n === 'Fernando Mendoza');
        return Object.keys(localStorage).filter(k => /^db_boards\/.+\/entries$/.test(k)).sort()
            .map(k => JSON.parse(localStorage.getItem(k))[id]).map(e => e && { place: [e.r, e.i, e.w], tag: e.g ?? null });
    });
    const before = await entries();
    expect(before.some(e => e?.place[0] != null), 'he is ranked in the seed').toBe(true);

    await page.locator('button', { hasText: 'Add Players' }).first().click();
    const dialog = page.locator('.modal-content.add-prospects');
    await dialog.getByPlaceholder('Player name').first().fill('Fernando Mendoza');
    await dialog.getByRole('button', { name: /^Review/ }).click();
    await dialog.locator('.review-candidate .up-match', { hasText: 'Fernando Mendoza' }).click();
    await dialog.getByRole('button', { name: /to board$/ }).click();
    await expect(dialog).toBeHidden();
    await page.waitForTimeout(500);

    expect(await entries()).toEqual(before);
});
