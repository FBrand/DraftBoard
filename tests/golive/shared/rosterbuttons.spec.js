/** Controls of the charts and the draft screen that had no test: "+ Add Position", your picks. */
import { collection, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';

const ME = 'second@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const T = (...g) => g.flatMap(x => [`@SPECS:${x}`, `@GUIDE:${x}`]);

async function on(browser, view, email = ME) {
    const s = await season();
    await put('settings/show', { s });
    const it = await open(browser, { view, email });
    await it.page.setViewportSize({ width: 1900, height: 1300 });
    await it.page.waitForTimeout(4000);
    return { ...it, s };
}

for (const [side, nth] of [['Offense', 0], ['Defense', 1]]) {
    test.describe(`F14 add a ${side} position`, () => {
        const button = page => page.getByRole('button', { name: '+ Add Position' }).nth(nth);
        const dialog = page => page.locator('.modal-content', { hasText: `Add ${side} Position` });
        const labels = page => page.locator('.roster-grid .rv-pos-cell');
        const charts = page => page.locator('.roster-body');
        async function asked(browser) {
            const it = await on(browser, 'roster');
            const count = await labels(it.page).count();
            await button(it.page).click();
            return { page: it.page, count };
        }
        test('happy: a new row, still there after a reload', { tag: T('chart-rows') }, async ({ browser }) => {
            const { page, count } = await asked(browser);
            await dialog(page).locator('input').fill('GOLIVE.1');
            await dialog(page).getByRole('button', { name: 'Add', exact: true }).click();
            await expect(labels(page)).toHaveCount(count + 1);
            await page.waitForTimeout(4000);
            await page.reload();
            await loaded(page, ME);
            await expect(charts(page).first()).toContainText('GOLIVE.1', { timeout: 45_000 });
        });
        test('bad: Cancel adds no row', { tag: T('chart-rows') }, async ({ browser }) => {
            const { page, count } = await asked(browser);
            await dialog(page).locator('input').fill('GOLIVE.1');
            await dialog(page).getByRole('button', { name: 'Cancel' }).click();
            await expect(labels(page)).toHaveCount(count);
        });
        test('bad: a blank name cannot be added', { tag: T('chart-rows') }, async ({ browser }) => {
            const { page } = await asked(browser);
            await dialog(page).locator('input').fill('   ');
            await expect(dialog(page).getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
        });
    });
}

test.describe('D21 your picks', () => {
    const mine = page => page.locator('.bottom-panel .bp-pick');
    const row = page => page.locator('.bp-picks-row');
    test('happy: a click opens that player\'s card', { tag: T('draft', 'player-card') }, async ({ browser }) => {
        const { page } = await on(browser, 'draft', null);
        const name = (await mine(page).first().locator('.player-name').innerText()).trim();
        await mine(page).first().click();
        await expect(page.getByText(/s Evaluation/)).toBeVisible({ timeout: 30_000 });
        await expect(page.locator('body')).toContainText(name);
    });
    test('bad: opening it writes nothing', { tag: T('draft', 'player-card') }, async ({ browser }) => {
        const { page } = await on(browser, 'draft');
        const before = JSON.stringify(await collection('players'));
        await mine(page).first().click();
        await page.waitForTimeout(2000);
        expect(JSON.stringify(await collection('players'))).toBe(before);
    });
    test('bad: a plain wheel moves a row too long for the screen, not the page', { tag: T('draft') }, async ({ browser }) => {
        const { page } = await on(browser, 'draft');
        await page.setViewportSize({ width: 700, height: 900 });
        await page.waitForTimeout(1000);
        test.skip(!await row(page).evaluate(el => el.scrollWidth > el.clientWidth), 'the row fits');
        await row(page).hover();
        await page.mouse.wheel(0, 400);
        await expect.poll(() => row(page).evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
    });
});
