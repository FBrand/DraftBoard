import { collection } from './emulator.mjs';
import { test, expect, open, loaded, pick } from './harness';
import { DB, freshDraft, lead } from './draftSetup';

const LEAD = 'lead@example.com';
const OTHER = 'second@example.com';
const headline = page => page.locator('.pick-info:visible').first();
const taken = async () => Object.values(await collection('players')).filter(p => p.y === 2026 && p.k != null).length;

test('a page that started without the database reads it once it answers, and follows the lead without a reload', async ({ browser }) => {
    test.setTimeout(240_000);
    await freshDraft();
    const { page: leading } = await lead(browser, LEAD);

    const { page } = await open(browser, { email: OTHER });
    await page.route(DB, route => route.abort());
    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('.season-banner', { hasText: 'Could not load' })).toBeVisible({ timeout: 90_000 });
    await page.evaluate(() => { window.__sameLoad = true; });

    await page.unroute(DB);
    await page.context().setOffline(true);
    await page.context().setOffline(false);
    await expect(page.locator('.season-banner', { hasText: 'Could not load' })).toHaveCount(0, { timeout: 90_000 });
    await loaded(page, OTHER);

    await pick(leading);
    await expect.poll(taken, { timeout: 30_000 }).toBe(1);
    await expect(headline(page)).toContainText('#2', { timeout: 30_000 });
    expect(await page.evaluate(() => window.__sameLoad), 'no page load').toBe(true);
});

test('the lead\x27s draft stays locked until it has been read again, and keeps its picks', async ({ browser }) => {
    test.setTimeout(240_000);
    await freshDraft();
    const { page } = await lead(browser, LEAD);
    await pick(page);
    await expect.poll(taken, { timeout: 30_000 }).toBe(1);

    await page.route(DB, route => route.abort());
    await page.reload({ waitUntil: 'commit' });
    const missing = page.locator('.season-banner', { hasText: 'Could not load' });
    await expect(missing).toBeVisible({ timeout: 90_000 });
    await page.unroute(DB);
    // The reads take their time.
    await page.route(DB, async (route) => {
        await new Promise(r => setTimeout(r, 4000));
        await route.continue().catch(() => {});
    });
    await page.context().setOffline(true);
    await page.context().setOffline(false);
    await expect(page.locator('.session-user-name')).toHaveText('lead', { timeout: 90_000 });
    await expect(missing).toBeVisible();
    await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();

    await expect(missing).toHaveCount(0, { timeout: 120_000 });
    await expect(headline(page)).toContainText('#2', { timeout: 60_000 });
    await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeEnabled();
    expect(await taken()).toBe(1);
});

test('a viewer who started without the database gets it once the connection is back', async ({ browser }) => {
    test.setTimeout(240_000);
    await freshDraft();
    const { page } = await open(browser);
    await page.route(DB, route => route.abort());
    await page.reload({ waitUntil: 'commit' });
    const missing = page.locator('.season-banner', { hasText: 'Could not load' });
    await expect(missing).toBeVisible({ timeout: 90_000 });
    await page.evaluate(() => { window.__sameLoad = true; });
    await page.unroute(DB);
    await page.context().setOffline(true);
    await page.context().setOffline(false);
    await expect(missing).toHaveCount(0, { timeout: 120_000 });
    expect(await page.evaluate(() => window.__sameLoad), 'no page load').toBe(true);
});
