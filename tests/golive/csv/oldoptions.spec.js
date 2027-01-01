/** The two boxes of "Import backup?" for a file of the old app: corrections and removed players. */
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { open, loaded } from '../../csv/helpers';
import { answerReview } from '../../support/review';
import { importBackup } from '../../support/header';

const master = () => readFileSync('tests/fixtures/sessions/master.json', 'utf8');
const T = (...g) => g.flatMap(x => [`@SPECS:${x}`, `@GUIDE:${x}`]);
const file = text => ({ name: 'master.json', mimeType: 'application/json', buffer: Buffer.from(text) });
const dialog = page => page.locator('.modal-content', { has: page.getByRole('button', { name: 'Replace everything' }) });

async function asked(page) {
    await open(page, 'roster');
    await expect(page.locator('.rv-slot.filled').first()).toBeVisible({ timeout: 45_000 });
    await importBackup(page, file(master()));
    await answerReview(page);
    await expect(dialog(page)).toBeVisible();
    return dialog(page).getByRole('checkbox');
}

test.describe('M12e the boxes of an old file', () => {
    test('happy: offered unticked, each can be ticked', { tag: T('csv', 'backup') }, async ({ page }) => {
        const boxes = await asked(page);
        expect(await boxes.count()).toBeGreaterThan(0);
        for (const box of await boxes.all()) {
            await expect(box).not.toBeChecked();
            await box.check();
            await expect(box).toBeChecked();
        }
    });
    test('bad: ticked and then Cancel changes nothing', { tag: T('csv', 'backup') }, async ({ page }) => {
        const boxes = await asked(page);
        const names = async () => page.locator('.rv-slot-name').allInnerTexts();
        const before = await names();
        for (const box of await boxes.all()) await box.check();
        await dialog(page).getByRole('button', { name: 'Cancel' }).click();
        await page.reload();
        await loaded(page);
        await expect(page.locator('.rv-slot.filled').first()).toBeVisible({ timeout: 45_000 });
        await page.waitForTimeout(3000);
        expect(await names()).toEqual(before);
    });
    test('bad: asked again, they are unticked again', { tag: T('csv', 'backup') }, async ({ page }) => {
        const boxes = await asked(page);
        for (const box of await boxes.all()) await box.check();
        await dialog(page).getByRole('button', { name: 'Cancel' }).click();
        await importBackup(page, file(master()));
        await answerReview(page);
        for (const box of await dialog(page).getByRole('checkbox').all()) await expect(box).not.toBeChecked();
    });
});
