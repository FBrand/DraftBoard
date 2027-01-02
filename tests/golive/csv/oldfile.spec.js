/** A file of the old app imported by somebody with no sign-in, on the CSV build: row M12c. */
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { open, loaded } from '../../csv/helpers';
import { answerReview, review } from '../../support/review';
import { importBackup } from '../../support/header';

const master = () => readFileSync('tests/fixtures/sessions/master.json', 'utf8');
const file = text => ({ name: 'master.json', mimeType: 'application/json', buffer: Buffer.from(text) });
const ir = page => page.locator('.roster-ir');
const names = page => page.locator('.rv-slot-name').allInnerTexts();
const picking = async (page, text = master()) => {
    await open(page, 'roster');
    await expect(page.locator('.rv-slot.filled').first()).toBeVisible({ timeout: 45_000 });
    const before = await names(page);
    await importBackup(page, file(text));
    return before;
};
const again = async (page) => {
    await page.reload();
    await loaded(page);
    await expect(page.locator('.rv-slot.filled').first()).toBeVisible({ timeout: 45_000 });
    await page.waitForTimeout(3000);
};

test('M12c happy: accepted, the old roster is here and still here after a reload', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:files', '@GUIDE:files', '@SPECS:backup', '@GUIDE:backup'] }, async ({ page }) => {
    await picking(page);
    await answerReview(page);
    await page.evaluate(() => { window.__same = true; });
    await page.getByRole('button', { name: 'Replace everything' }).click();
    await page.waitForFunction(() => !window.__same, null, { timeout: 60_000 });
    await loaded(page);
    await expect(ir(page)).toContainText('Tyquan Thornton', { timeout: 45_000 });
    await again(page);
    await expect(ir(page)).toContainText('Tyquan Thornton');
});
test('M12c bad: cancelled at the review, nothing changes', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:files', '@GUIDE:files', '@SPECS:backup', '@GUIDE:backup'] }, async ({ page }) => {
    const before = await picking(page);
    const modal = await review(page);
    await modal.getByRole('button', { name: 'Cancel' }).click();
    await again(page);
    expect(await names(page)).toEqual(before);
});
test('M12c bad: said no to "Replace everything", nothing changes', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:files', '@GUIDE:files', '@SPECS:backup', '@GUIDE:backup'] }, async ({ page }) => {
    const before = await picking(page);
    await answerReview(page);
    await page.locator('.modal-content', { has: page.getByRole('button', { name: 'Replace everything' }) })
        .getByRole('button', { name: 'Cancel' }).click();
    await again(page);
    expect(await names(page)).toEqual(before);
});
/* The window asks before it reads the file; the refusal comes after the yes. */
for (const [what, text] of [['half a file', () => master().slice(0, 5000)], ['another app\x27s file', () => '{}']]) {
    test(`M12c bad: ${what} is refused, said so, and nothing changes`, { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:files', '@GUIDE:files', '@SPECS:backup', '@GUIDE:backup'] }, async ({ page }) => {
        const before = await picking(page, text());
        await page.getByRole('button', { name: 'Replace everything' }).click();
        await expect(page.locator('body')).toContainText(/Not a (valid session|DraftBoard session) file/);
        await again(page);
        expect(await names(page)).toEqual(before);
    });
}
