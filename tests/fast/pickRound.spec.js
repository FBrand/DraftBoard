import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';

/** A board has him in the sixth round; he went in the fifth, and the roster says what happened. */
test('roster: a drafted player shows the round he went in, not where a board had him', async ({ page }) => {
    await openWarm(page, 'roster');
    const card = page.locator('.rv-slot', { hasText: 'Cyrus Allen' });
    await expect(card).toContainText('176', { timeout: 30_000 });
    await expect(card).toContainText('R5: 176');
});
