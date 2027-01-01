/** Manage menu, row M6 Data problems: the build that reads files. */
import { test, expect } from '@playwright/test';
import { serve, open, manage } from '../../csv/helpers';

const CLEAN = { '2026/players.csv': 'name,position,school\nAlex Arno,QB,Somewhere\n' };
const problems = page => page.locator('.data-problems li');
const trigger = page => page.locator('.view-tabbar-actions .app-menu-trigger');

async function start(page, files) {
    await serve(page, files);
    await open(page, 'draft');
}

test.describe('M6 Data problems', () => {
    test('happy: each fault is listed with its file and line', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ page }) => {
        await start(page, { '2026/players.csv': 'name,position,school\nAlex Arno,QB,Somewhere\n,RB,Nowhere\n' });
        await manage(page, /Data problems/);
        await expect(problems(page)).toHaveCount(1);
        await expect(problems(page)).toContainText('2026/players.csv, line 3');
        await expect(problems(page)).toContainText('A row without a name.');
        await page.keyboard.press('Escape');
        await expect(problems(page)).toHaveCount(0);
    });
    test('bad: with nothing wrong the menu does not offer it', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ page }) => {
        await start(page, CLEAN);
        await trigger(page).click();
        await expect(page.getByRole('menuitem', { name: 'Seasons' })).toBeVisible();
        await expect(page.getByRole('menuitem', { name: 'Data problems' })).toHaveCount(0);
    });
    test('bad: a file without the name column is reported, the app still opens', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ page }) => {
        await start(page, { ...CLEAN, '2026/picks.csv': 'who,pick\nAlex Arno,1\n' });
        await manage(page, /Data problems/);
        await expect(problems(page).filter({ hasText: '2026/picks.csv' })).toContainText('No "name" column');
    });
    test('bad: a web page served in place of a file is reported', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ page }) => {
        await start(page, { ...CLEAN, '2026/picks.csv': '<!doctype html>\n<html><body>Not found</body></html>\n' });
        await manage(page, /Data problems/);
        await expect(problems(page).filter({ hasText: '2026/picks.csv' }).first()).toBeVisible();
    });
});

test.describe('M6b closing Data problems', () => {
    const box = page => page.locator('.modal-content', { hasText: 'Data problems' });
    const tags = { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:sign-in', '@GUIDE:sign-in'] };
    const shown = async page => {
        await start(page, { '2026/players.csv': 'name,position,school\nAlex Arno,QB,Somewhere\n,RB,Nowhere\n' });
        await manage(page, /Data problems/);
        await expect(problems(page)).toHaveCount(1);
    };
    test('happy: × closes it and it can be opened again', tags, async ({ page }) => {
        await shown(page);
        await box(page).locator('.close-button').click();
        await expect(box(page)).toHaveCount(0);
        await manage(page, /Data problems/);
        await expect(problems(page)).toHaveCount(1);
    });
    test('bad: a click on the window itself does not close it', tags, async ({ page }) => {
        await shown(page);
        await box(page).locator('h2').click();
        await expect(box(page)).toBeVisible();
    });
    test('bad: a click beside it closes it and the fault is still reported', tags, async ({ page }) => {
        await shown(page);
        await page.mouse.click(5, 600);
        await expect(box(page)).toHaveCount(0);
        await manage(page, /Data problems/);
        await expect(problems(page)).toHaveCount(1);
    });
});
