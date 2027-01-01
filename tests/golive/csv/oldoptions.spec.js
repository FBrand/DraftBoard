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

/* An old file that had somebody removed: the second box. */
const withRemoval = () => {
    const file_ = JSON.parse(master());
    const season = Object.keys(JSON.parse(file_.data.db_seasons))[0];
    file_.data[`db_seasons/${season}/stages`] = JSON.stringify({
        prospects_v1: { value: { players: [], hidden: [{ name: 'Fernando Mendoza', position: 'QB', school: 'Indiana' }] } },
    });
    return JSON.stringify(file_);
};
const him = page => page.locator('.scouting-rank-row', { hasText: 'Fernando Mendoza' });
const ranking = async page => {
    await page.goto('/?view=scouting');
    await loaded(page);
    await expect(page.locator('.scouting-rank-row').first()).toBeVisible({ timeout: 45_000 });
    await page.waitForTimeout(3000);
};
const removal = page => dialog(page).getByRole('checkbox', { name: /Also remove the players you had removed/ });
async function offeredRemoval(page) {
    await ranking(page);
    await expect(him(page).first()).toBeVisible();
    await importBackup(page, file(withRemoval()));
    await answerReview(page);
    await expect(removal(page)).not.toBeChecked();
}
const replace = async page => {
    await page.evaluate(() => { window.__same = true; });
    await page.getByRole('button', { name: 'Replace everything' }).click();
    await page.waitForFunction(() => !window.__same, null, { timeout: 60_000 });
    await loaded(page);
};

test.describe('M12f remove who the old app had removed', () => {
    test('happy: ticked, the player is gone after the import', { tag: T('csv', 'backup') }, async ({ page }) => {
        await offeredRemoval(page);
        await removal(page).check();
        await replace(page);
        await ranking(page);
        await expect(him(page)).toHaveCount(0);
    });
    test('bad: left unticked, the player stays', { tag: T('csv', 'backup') }, async ({ page }) => {
        await offeredRemoval(page);
        await replace(page);
        await ranking(page);
        await expect(him(page).first()).toBeVisible();
    });
    test('bad: ticked and then Cancel, the player stays', { tag: T('csv', 'backup') }, async ({ page }) => {
        await offeredRemoval(page);
        await removal(page).check();
        await dialog(page).getByRole('button', { name: 'Cancel' }).click();
        await ranking(page);
        await expect(him(page).first()).toBeVisible();
    });
});

test.describe('M12g leaving "Import backup?"', () => {
    const box = page => page.locator('.rv-inline-dialog .modal-content');
    const names = page => page.locator('.rv-slot-name').allInnerTexts();
    const shown = async page => { await asked(page); return names(page); };
    test('happy: × closes it and nothing is imported', { tag: T('csv', 'backup') }, async ({ page }) => {
        const before = await shown(page);
        await box(page).locator('.close-btn').click();
        await expect(box(page)).toHaveCount(0);
        expect(await names(page)).toEqual(before);
    });
    test('bad: a click on the window itself keeps it open', { tag: T('csv', 'backup') }, async ({ page }) => {
        await shown(page);
        await box(page).locator('h2').click();
        await expect(box(page)).toBeVisible();
    });
    test('bad: a click beside it closes it and nothing is imported', { tag: T('csv', 'backup') }, async ({ page }) => {
        const before = await shown(page);
        await page.mouse.click(5, 600);
        await expect(box(page)).toHaveCount(0);
        expect(await names(page)).toEqual(before);
    });
});
