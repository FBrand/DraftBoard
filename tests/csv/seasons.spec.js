/** A visitor's own seasons and boards, beside what the data files hold and come to hold. */
import { test, expect } from '@playwright/test';
import { example, open, serve } from './helpers';
import {
    addPlayers, ownLayer, reload, reloading, renamesOnlyOwn, rollBack, rollOver, row, seasonRows, tab, view,
} from '../support/viewer';

/** The data as the experts have it after renaming a player of the 2026 class who is on the roster. */
const corrected = files => Object.fromEntries(Object.entries(files)
    .map(([path, text]) => [path, text.replaceAll('Mansoor Delane', 'Mansoor Corrected')]));

const ownPlayers = async page => Object.values((await ownLayer(page, 'csv')).players ?? {});

test('"Viewe should be able to create new season for themselves!": and the corrections still arrive', async ({ page }) => {
    await open(page, 'roster');
    const year = await rollOver(page);
    expect((await seasonRows(page)).find(r => r.startsWith(String(year)))).toMatch(/yours/i);
    expect(await ownPlayers(page), 'no published player is copied').toEqual([]);

    await serve(page, corrected(example()));
    await reload(page);
    await view(page, year - 1);
    await tab(page, 'scouting');
    await expect(row(page, 'Mansoor Corrected')).toBeVisible();
    expect(await ownPlayers(page)).toEqual([]);
});

test('a visitor joins a year the files started, and keeps seeing their corrections', async ({ page }) => {
    const files = example();
    files['2027/boards/consensus.csv'] = files['2026/boards/consensus.csv'];
    await serve(page, files);
    await open(page, 'roster');
    // The files' newest year is where a first visit starts: left, then joined again.
    await rollBack(page);
    await rollOver(page, 2027);

    await serve(page, corrected(files));
    await reload(page);
    await view(page, 2026);
    await tab(page, 'scouting');
    await expect(row(page, 'Mansoor Corrected')).toBeVisible();
});

test('"can do everything": a visitor rolls back the season only they have', async ({ page }) => {
    await open(page, 'roster');
    const official = () => page.locator('.rv-slot.filled .rv-slot-name').allInnerTexts();
    await expect(page.locator('.rv-slot.filled').first()).toBeVisible();
    const roster = await official();
    await tab(page, 'draft');
    const picks = await page.locator('.pick-section').innerText();
    const year = await rollOver(page);
    await rollBack(page);
    expect((await seasonRows(page)).filter(r => r.startsWith(String(year)))).toEqual([]);

    const layer = await ownLayer(page, 'csv');
    const left = Object.entries(layer).filter(([path, docs]) => path.includes(`s_${year}`) && Object.keys(docs).length);
    expect(left.map(([path]) => path), 'nothing of that year is left in their browser').toEqual([]);
    expect(Object.keys(layer.players ?? {})).toEqual([]);
    await tab(page, 'draft');
    await expect(page.locator('.pick-section')).toHaveText(picks, { useInnerText: true });
    await tab(page, 'roster');
    await expect.poll(official).toEqual(roster);
});

test('a player a visitor folds into a published one stays the published player', async ({ page }) => {
    await open(page, 'scouting');
    await addPlayers(page, ['Delane Copy']);
    await row(page, 'Mansoor Delane').click();
    const panel = page.locator('.side-panel.right-panel');
    await panel.getByRole('button', { name: 'Edit name, position and school' }).click();
    await panel.getByLabel('Fold a duplicate into this player').fill('Delane Copy');
    await panel.locator('.ap-link', { hasText: 'Delane Copy' }).click();
    await reloading(page, () => page.locator('.rv-inline-dialog').getByRole('button', { name: 'Merge', exact: true }).click());
    await expect(row(page, 'Mansoor Delane')).toBeVisible();
    await expect(page.locator('.sg-row', { hasText: 'Delane Copy' })).toHaveCount(0);

    await serve(page, corrected(example()));
    await reload(page);
    await expect(row(page, 'Mansoor Corrected')).toBeVisible();
    expect((await ownLayer(page, 'csv')).players?.p_plph12x7).toBeUndefined();
});

test('a visitor renames their own board and no published one', async ({ page }) => {
    await open(page, 'scouting');
    await renamesOnlyOwn(page);
});
