import { test, expect } from '@playwright/test';
import { openWarm } from './helpers';
import { ownBoard } from '../support/header';

/** The backup dialog, and the line that says there is work only this browser holds. */
const dialog = page => page.locator('.backup-dialog');
const reminder = page => page.locator('.backup-due');
const openDialog = async (page) => {
    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: 'Backup…' }).click();
};

test.skip(({ viewport }) => viewport.width < 1000, 'the card needs the desktop layout');

test('a change is offered for backup a day later, and a download answers it', async ({ page }) => {
    await page.clock.install();
    await openWarm(page, 'scouting');
    await ownBoard(page);
    await expect(reminder(page)).toHaveCount(0);
    await openDialog(page);
    await expect(dialog(page)).toContainText('No backup downloaded from this browser yet.');
    await dialog(page).getByRole('button', { name: 'Close' }).click();

    await page.locator('.sg-row').first().click();
    await page.locator('.scouting-tag-btn', { hasText: 'Avoid' }).first().click();
    await page.clock.fastForward('25:00:00');
    await expect(reminder(page)).toContainText('Not backed up: changes since');

    await reminder(page).getByRole('button', { name: 'Back up' }).click();
    const download = page.waitForEvent('download');
    await dialog(page).getByRole('button', { name: 'Download backup' }).click();
    await download;
    await expect(dialog(page)).toContainText('Last download started');
    await expect(reminder(page)).toHaveCount(0);
});

test('"Not now" puts the reminder away', async ({ page }) => {
    await page.clock.install();
    await openWarm(page, 'scouting');
    await ownBoard(page);
    await page.locator('.sg-row').first().click();
    await page.locator('.scouting-tag-btn', { hasText: 'Avoid' }).first().click();
    await page.clock.fastForward('25:00:00');
    await reminder(page).getByRole('button', { name: 'Not now' }).click();
    await expect(reminder(page)).toHaveCount(0);
    await page.clock.fastForward('48:00:00');
    await expect(reminder(page)).toHaveCount(0);
});

for (const [name, promise, says] of [
    ['agreed', { persisted: true, persist: true }, /has agreed not to delete/],
    ['not asked for', { persisted: false, persist: true }, /may delete this data/],
    ['refusing', { persisted: false, persist: false }, /may delete this data/],
    ['unable', null, /cannot promise/],
]) {
    test(`the dialog says what a browser that is ${name} will do with the data`, async ({ page }) => {
        await page.addInitScript((answer) => {
            Object.defineProperty(navigator, 'storage', {
                configurable: true,
                value: answer ? { persisted: async () => answer.persisted, persist: async () => answer.persist } : undefined,
            });
        }, promise);
        await openWarm(page, 'roster');
        await openDialog(page);
        await expect(dialog(page)).toContainText(says);
        const ask = dialog(page).getByRole('button', { name: 'Ask the browser to keep it' });
        if (promise?.persisted === false) {
            await ask.click();
            await expect(dialog(page)).toContainText(promise.persist ? /has agreed/ : /The browser said no/);
        } else await expect(ask).toHaveCount(0);
    });
}
