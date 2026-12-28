import { test } from '@playwright/test';
import { expect, openWarm, gotoTab, dragTo, slotNames } from './helpers';
import { board, more, moreItem, openMore, ownBoard } from '../support/header';

/** A stage of one's own put back from its More menu, with a backup first. */
const dialog = page => page.locator('.reset-dialog');

test.skip(({ viewport }) => viewport.width < 1000, 'the chart drag needs the desktop layout');

/** Resets with the box ticked: the file comes down, and the page waits to be told to reload. */
async function reset(page, says) {
    await expect(dialog(page).getByLabel('Back up first')).toBeChecked();
    const download = page.waitForEvent('download', { timeout: 90_000 });
    await dialog(page).getByRole('button', { name: 'Reset', exact: true }).click();
    await download;
    await expect(dialog(page)).toContainText(says, { timeout: 60_000 });
    await dialog(page).getByRole('button', { name: 'OK' }).click();
    await page.waitForSelector('.view-tabbar', { timeout: 45_000 });
}

test('scouting: one\'s boards are replaced by one empty board', async ({ page }) => {
    await openWarm(page, 'scouting');
    await openMore(page);
    await expect(moreItem(page, 'Reset Scouting…')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await ownBoard(page);

    await more(page, 'Reset Scouting…');
    await reset(page, 'Backup downloaded. Reset: Scouting.');

    // With three personal boards they share a menu.
    await board(page).getByRole('button', { name: /▾$/ }).click({ timeout: 30_000 });
    await expect(page.getByRole('menuitem', { name: 'My board', exact: true })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Mine', exact: true })).toHaveCount(0);
});

for (const [tab, entry, label] of [['roster', 'Reset Roster…', 'Roster'], ['fa', 'Reset Free Agency…', 'Free agency']]) {
    test(`${tab}: one's own chart is reset from its menu`, async ({ page }) => {
        await openWarm(page, tab);
        await page.waitForSelector('.rv-slot-name', { timeout: 45_000 });
        const official = await slotNames(page);
        await dragTo(page, page.locator('.rv-slot-name').nth(0), page.locator('.rv-slot-name').nth(2));
        await expect.poll(() => slotNames(page)).not.toEqual(official);

        await more(page, entry);
        await reset(page, `Reset: ${label}.`);
        await gotoTab(page, tab);
        if (tab === 'roster') {
            await expect(page.locator('.rv-slot').first()).toBeVisible({ timeout: 45_000 });
            await expect(page.locator('.rv-slot-name')).toHaveCount(0);
        } else await expect.poll(() => slotNames(page), { timeout: 45_000 }).toEqual(official);
    });
}

test('the season window: what is ticked, what there is nothing of, and one reset', async ({ page }) => {
    await openWarm(page, 'roster');
    await page.waitForSelector('.rv-slot-name', { timeout: 45_000 });
    await dragTo(page, page.locator('.rv-slot-name').nth(0), page.locator('.rv-slot-name').nth(2));
    const open = async () => {
        await page.locator('.view-tabbar-actions .app-menu-trigger').click();
        await page.getByRole('menuitem', { name: 'Reset Season…' }).click();
    };
    await open();
    const line = name => dialog(page).getByRole('checkbox', { name });
    await expect(line('Back up first')).toBeChecked();
    await expect(line(/^Roster/)).toBeChecked();
    // Nothing of these is one's own yet: greyed and not ticked.
    for (const name of [/^Free agency/, /^Draft/, /^UDFA signings/, /^Scouting/]) {
        await expect(line(name)).toBeDisabled();
        await expect(line(name)).not.toBeChecked();
    }
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();

    await open();
    await reset(page, 'Backup downloaded. Reset: Roster.');
    await gotoTab(page, 'roster');
    await expect(page.locator('.rv-slot').first()).toBeVisible({ timeout: 45_000 });
    await expect(page.locator('.rv-slot-name')).toHaveCount(0);
});
