import { test, expect } from '@playwright/test';
import { openWarm } from './helpers.js';
import { ownBoard } from '../support/header';

/**
 * What a person sees when the store refuses to save.
 *
 * This was unit-tested and never proven in a browser, which is where it
 * matters: the failure is silent by construction — writes are asynchronous and
 * the edit is already on screen, so nothing about the page says it did not
 * land. The whole point of the sync widget is that "your work is not saved" is
 * information the app owes the user immediately.
 *
 * The refusal is stubbed rather than produced by filling the quota for real.
 * Filling it is not deterministic: how many bytes of headroom are left decides
 * whether the next 71-byte write happens to fit, and a test that passes
 * because the write SUCCEEDED proves nothing at all.
 */
test('a change the browser cannot keep is said, and stays on screen', async ({ page }) => {
    await openWarm(page, 'scouting');
    await ownBoard(page);
    await page.locator('.sg-row').first().click();
    await expect(page.locator('.side-panel.right-panel')).toBeVisible();

    // Quiet while everything is saving — the widget only speaks up when there
    // is something to say.
    await expect(page.locator('.sync-status')).toHaveCount(0);

    await page.evaluate(() => {
        IDBObjectStore.prototype.put = () => { throw new DOMException('quota', 'QuotaExceededError'); };
    });

    await page.locator('.side-panel.right-panel button').filter({ hasText: /Avoid/i }).first().click();

    const widget = page.locator('.sync-status');
    await expect(widget).toBeVisible({ timeout: 10_000 });
    await expect(widget).toHaveClass(/sync-status--failed/);
    // The advice is the useful half: it says what is wrong and what to do.
    await expect(widget).toContainText(/not being kept/i);
    await expect(widget.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(widget.getByRole('button', { name: 'Save to a file' })).toBeVisible();

    // And the edit stays on screen: losing it silently is the worst outcome.
    await expect(page.locator('.scouting-tag-btn.active, .scouting-tag-btn[aria-pressed=true]')).toHaveCount(1);
});
