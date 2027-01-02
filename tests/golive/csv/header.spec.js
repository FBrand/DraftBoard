/** The header on the CSV build: rows G1 and G2. */
import { test, expect } from '@playwright/test';
import { example, serve, open, loaded } from '../../csv/helpers';
import { more } from '../../support/header';

const tab = (page, name) => page.locator('.view-tabbar button', { hasText: name });
const view = page => new URL(page.url()).searchParams.get('view');
const close = page => page.getByRole('button', { name: 'Close', exact: true });
const current = page => page.locator('[aria-current="page"], [aria-selected="true"], .help-tab.active').first();
const start = async (page) => { await serve(page, example()); await open(page, 'draft'); };

test.describe('G1 phase tabs', () => {
    test('happy: every tab opens its stage and says so in the address', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:navigation', '@GUIDE:navigation'] }, async ({ page }) => {
        await start(page);
        for (const [name, id, shown] of [['Free Agency', 'fa', '.roster-view'], ['Scouting', 'scouting', '.scouting-layout'],
            ['Draft Board', 'draft', '.main-layout'], ['UDFA', 'udfa', '.udfa-body'], ['Roster', 'roster', '.roster-view']]) {
            await tab(page, name).click();
            await expect.poll(() => view(page)).toBe(id);
            await expect(page.locator('.view-tab.active')).toContainText(name);
            await expect(page.locator(shown).first()).toBeVisible();
        }
    });
    test('bad: an address naming no stage still opens the app', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:navigation', '@GUIDE:navigation'] }, async ({ page }) => {
        await start(page);
        await page.goto('/?view=nonsense');
        await loaded(page);
        await expect(page.locator('.roster-view, .main-layout, .scouting-layout').first()).toBeVisible();
    });
    test('bad: back, forward and reload land on the stage of the address', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:navigation', '@GUIDE:navigation'] }, async ({ page }) => {
        await start(page);
        await tab(page, 'Roster').click();
        await tab(page, 'Scouting').click();
        await page.goBack();
        await expect.poll(() => view(page)).toBe('roster');
        await expect(page.locator('.view-tab.active')).toContainText('Roster');
        await page.goForward();
        await page.reload();
        await loaded(page);
        await expect(page.locator('.scouting-layout')).toBeVisible();
    });
});

test.describe('G2 help', () => {
    test('happy: the header opens Basics, the More menu the screen\x27s topic, and it closes', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:navigation', '@GUIDE:navigation'] }, async ({ page }) => {
        await start(page);
        await page.getByRole('button', { name: /Help/ }).first().click();
        await expect(current(page)).toContainText('Basics');
        await close(page).click();
        await more(page, 'Help');
        await expect(current(page)).toContainText('Draft');
    });
    test('bad: a topic that does not exist opens the help all the same', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:navigation', '@GUIDE:navigation'] }, async ({ page }) => {
        await start(page);
        await page.goto('/?help=nonsense');
        await loaded(page);
        await expect(close(page)).toBeVisible();
        await expect(page.getByRole('dialog', { name: 'Help' }).locator('h1').first()).not.toBeEmpty({ timeout: 60_000 });
    });
    test('bad: Escape closes it and the screen stays', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:navigation', '@GUIDE:navigation'] }, async ({ page }) => {
        await start(page);
        await page.getByRole('button', { name: /Help/ }).first().click();
        await expect(close(page)).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(close(page)).toHaveCount(0);
        await expect(page.locator('.main-layout')).toBeVisible();
    });
});
