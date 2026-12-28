import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';
import { board, moreItem, openMore, ownBoard, showing } from '../support/header';

/** A board of one's own can be deleted, after a question. A published one cannot. */
test('scouting: deleting one\'s own board asks first, and leaves the published ones', async ({ page }) => {
    await openWarm(page, 'scouting');
    await page.waitForSelector('.sg-row', { timeout: 45_000 });
    const remove = moreItem(page, 'Delete this board…');
    await openMore(page);
    await expect(remove).toHaveCount(0);
    await page.keyboard.press('Escape');

    await ownBoard(page);
    await openMore(page);
    await remove.click();
    const dialog = page.locator('.rv-inline-dialog');
    await expect(dialog).toContainText('Delete "Mine"?');
    await expect(dialog).toContainText('Its ranking and tags will be removed.');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(board(page)).toContainText('Mine');

    await openMore(page);
    await remove.click();
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
    await showing(page, 'Consensus');
    await expect(board(page).locator('.switcher-btn')).toHaveText(['Consensus', 'Dan', 'Ryan']);
    await page.reload();
    await page.waitForSelector('.sg-row', { timeout: 45_000 });
    await expect(board(page).locator('.switcher-btn')).toHaveText(['Consensus', 'Dan', 'Ryan']);
});
