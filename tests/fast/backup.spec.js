import { test, expect } from '@playwright/test';
import { openWarm } from './helpers';
import { openBackup, ownBoard } from '../support/header';

/** The backup dialog, and the line that says there is work only this browser holds. */
const dialog = page => page.locator('.backup-dialog');
const reminder = page => page.locator('.backup-due');

test.skip(({ viewport }) => viewport.width < 1000, 'the card needs the desktop layout');

test('a change is offered for backup a day later, and a download answers it', async ({ page }) => {
    await page.clock.install();
    await openWarm(page, 'scouting');
    await ownBoard(page);
    await expect(reminder(page)).toHaveCount(0);
    await openBackup(page);
    await expect(dialog(page)).toContainText('No backup downloaded yet.');
    await dialog(page).getByRole('button', { name: 'Close' }).click();

    await page.locator('.sg-row').first().click();
    await page.locator('.scouting-tag-btn', { hasText: 'Avoid' }).first().click();
    await page.clock.fastForward('25:00:00');
    await expect(reminder(page)).toContainText('Not backed up: changes since');

    await reminder(page).getByRole('button', { name: 'Back up' }).click();
    const download = page.waitForEvent('download');
    await dialog(page).getByRole('button', { name: 'Download backup' }).click();
    await download;
    await expect(dialog(page)).toContainText('Last download:');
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

test('one menu entry, and a window that says where a visitor\x27s data is', async ({ page }) => {
    await openWarm(page, 'roster');
    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await expect(page.getByRole('menuitem', { name: 'Backup…' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /Full Session/ })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await openBackup(page);
    await expect(dialog(page)).toContainText('All your data lives in this browser only. The browser might delete it without warning.');
    await expect(dialog(page)).toContainText('Allowing permanent storage, or adding the app to your home screen or desktop, reduces that risk. A backup file lets you restore your data.');
    await expect(dialog(page)).not.toContainText('starts empty');
});

// An iPad says it is a Mac: only touch gives it away.
for (const [device, agent, touch, warned] of [
    ['an iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5, 1],
    ['an iPad', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5, 1],
    ['a Mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0, 0],
]) {
    test(`the window warns that the home screen app starts empty on ${device}`, async ({ page }) => {
        await page.addInitScript(([userAgent, points]) => {
            Object.defineProperty(navigator, 'userAgent', { configurable: true, value: userAgent });
            Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: points });
        }, [agent, touch]);
        await openWarm(page, 'roster');
        await openBackup(page);
        await expect(dialog(page).getByText('The home screen app starts empty. Download a backup first and import it there.')).toHaveCount(warned);
    });
}

for (const [name, promise, says] of [
    ['agreed', { persisted: true, persist: true }, 'Permanent storage is allowed.'],
    ['not asked for', { persisted: false, persist: true }, 'Allow permanent storage'],
    ['refusing', { persisted: false, persist: false }, 'Allow permanent storage'],
    ['unable', null, null],
]) {
    test(`the window offers what a browser that is ${name} can do about keeping the data`, async ({ page }) => {
        await page.addInitScript((answer) => {
            Object.defineProperty(navigator, 'storage', {
                configurable: true,
                value: answer ? { persisted: async () => answer.persisted, persist: async () => answer.persist } : undefined,
            });
        }, promise);
        await openWarm(page, 'roster');
        await openBackup(page);
        const allow = dialog(page).getByRole('button', { name: 'Allow permanent storage' });
        if (says) await expect(dialog(page)).toContainText(says);
        if (promise?.persisted === false) {
            await allow.click();
            await expect(dialog(page)).toContainText(promise.persist ? 'Permanent storage is allowed.' : 'The browser said no.');
        } else await expect(allow).toHaveCount(0);
        if (!promise) await expect(dialog(page)).not.toContainText('Permanent storage is allowed.');
    });
}
