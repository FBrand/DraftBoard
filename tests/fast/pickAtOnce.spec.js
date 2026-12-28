import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';
import { more } from '../support/header';
import { draftAlone, ownPicks } from '../support/ownDraft';

/**
 * A click in the instant after the screen has changed. The save still pending
 * for the screen before it took the click for its own and wrote the old draft.
 */
test('a pick made the moment the board appears is saved', async ({ page }) => {
    test.skip(page.viewportSize().width < 800, 'the player list is off-canvas on a phone');
    await openWarm(page, 'draft');
    await draftAlone(page);
    await more(page, /Reset Draft/);
    await page.getByLabel('Back up first').uncheck();
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    const headline = page.locator('.pick-info:visible').first();
    await expect(headline).toContainText('#1');

    await page.addInitScript(() => {
        if (sessionStorage.getItem('picked')) return;
        new MutationObserver((_, watching) => {
            const card = document.querySelector('.left-panel .player-card:not(.drafted)');
            if (!card) return;
            watching.disconnect();
            sessionStorage.setItem('picked', card.querySelector('.player-name').textContent.trim());
            card.click();
        }).observe(document, { childList: true, subtree: true });
    });
    await page.reload();
    await expect(headline).toContainText('#2', { timeout: 30_000 });
    const name = await page.evaluate(() => sessionStorage.getItem('picked'));

    await page.reload();

    await expect(headline).toContainText('#2', { timeout: 30_000 });
    await expect.poll(async () => (await ownPicks(page)).find(p => p.name === name)?.pickNumber).toBe(1);
});
