import { collection } from './emulator.mjs';
import { test, expect, open, signIn, rollOver as expertRollOver, openSeasons } from './harness';
import { reload, rollBack, rollOver, seasonRows } from '../support/viewer';

/** A visitor's year beside the experts'. A visitor alone: tests/csv/seasons.spec.js. */
const EXPERT = 'lead@example.com';
const of = async (path, year) => Object.entries(await collection(path)).find(([, s]) => s.y === year);

test('a year the experts removed does not count as there', async ({ browser }) => {
    test.setTimeout(240_000);
    const expert = (await open(browser, { view: 'draft', email: EXPERT })).page;
    await expertRollOver(expert, EXPERT, 2027);
    await rollBack(expert);
    await expect.poll(async () => (await of('seasons', 2027))[1].t).toBe('scrapped');

    const viewer = (await open(browser, { view: 'roster' })).page;
    await rollOver(viewer, 2027);
    expect((await seasonRows(viewer)).find(r => r.startsWith('2027'))).toMatch(/yours/i);
    await expertRollOver(expert, EXPERT, 2027);
    await reload(viewer);
    await rollBack(expert);
    await reload(viewer);
    expect((await seasonRows(viewer)).filter(r => r.startsWith('2027'))).toHaveLength(1);
});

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
