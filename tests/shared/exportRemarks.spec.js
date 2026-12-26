import { readFileSync } from 'node:fs';
import { test, expect, open } from './harness.js';

const reads = lines => lines.filter(l => l.includes('[trace] read evaluations')).length;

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

test('a viewer\'s board export has their notes and reads nobody\'s remarks', async ({ browser }) => {
    const { page, traces } = await open(browser, { view: 'scouting' });
    await note(page, 0, 'Seen from the stands');
    await note(page, 1, 'Fast off the line');
    const reloaded = traces.length;
    await page.reload();
    await expect(page.locator('.side-panel.right-panel').getByText('Fast off the line')).toBeVisible({ timeout: 60_000 });
    // The open card reads its own player; that one is not the export's.
    await expect.poll(() => reads(traces.slice(reloaded)), { timeout: 30_000 }).toBeGreaterThan(0);
    const since = traces.length;
    const text = await exported(page);
    expect(text).toContain('Seen from the stands');
    expect(text).toContain('Fast off the line');
    expect(reads(traces.slice(since))).toBe(0);
});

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
