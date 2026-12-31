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
