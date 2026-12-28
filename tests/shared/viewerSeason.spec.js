import { collection } from './emulator.mjs';
import { test, expect, open, signIn, openSeasons } from './harness';
import { reload, rollOver } from '../support/viewer';

/** A year started before signing in. A visitor alone: tests/csv/seasons.spec.js. */
const EXPERT = 'lead@example.com';
const of = async (path, year) => Object.entries(await collection(path)).find(([, s]) => s.y === year);

// X (L): stays until there is a backend with a sign-in and no database.
test('an expert who started a year as a visitor still creates it for everybody', async ({ browser }) => {
    test.setTimeout(180_000);
    const page = (await open(browser, { view: 'draft' })).page;
    const year = await rollOver(page);
    await signIn(page, EXPERT);
    await reload(page);
    await openSeasons(page);
    await page.locator('#season-year').fill(String(year));
    await page.locator('.season-modal').getByRole('button', { name: 'Roll over' }).click();
    await expect.poll(async () => !!(await of('seasons', year)), { timeout: 30_000 }).toBe(true);
});
