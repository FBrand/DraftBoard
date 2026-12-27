import { readFileSync } from 'node:fs';
import { test, expect, open } from './harness.js';

async function note(page, row, text) {
    const panel = page.locator('.side-panel.right-panel');
    await page.locator('.sg-row').nth(row).click();
    const box = panel.locator('.scouting-list-add').first();
    await box.locator('input').fill(text);
    await box.locator('button').click();
    await expect(panel.getByText(text)).toBeVisible();
}

async function exported(page) {
    const download = page.waitForEvent('download');
    await page.locator('.top-panel .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: /Export Board CSV/i }).click();
    return readFileSync(await (await download).path(), 'utf8');
}

test('an expert\'s board export has the notes on players not opened since the page loaded', async ({ browser }) => {
    const { page } = await open(browser, { view: 'scouting', email: 'ryan@example.com' });
    // The card is read-only on a board nobody maintains.
    await page.getByRole('button', { name: 'Maintain it' }).click();
    await expect(page.getByText('You maintain the')).toBeVisible();
    await note(page, 0, 'Plays through contact');
    await note(page, 1, 'Late hands');
    await page.reload();
    await expect(page.locator('.side-panel.right-panel').getByText('Late hands')).toBeVisible({ timeout: 60_000 });
    const text = await exported(page);
    expect(text).toContain('Plays through contact');
    expect(text).toContain('Late hands');
});
