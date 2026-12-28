/** What somebody who is not signed in does, on any build. */
import { expect } from '@playwright/test';
import { board, boardOption, more } from './header';
import { inStore } from './kept';

export async function settled(page) {
    await page.waitForSelector('.view-tabbar', { timeout: 60_000 });
    await expect(page.locator('.loading')).toHaveCount(0, { timeout: 60_000 });
}

export const TAB = { fa: 'Free Agency', scouting: 'Scouting', draft: 'Draft Board', udfa: 'UDFA', roster: 'Roster' };
export const tab = (page, name) => page.locator('.view-tabbar button', { hasText: TAB[name] }).click();

export async function openSeasons(page) {
    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: /Seasons/ }).click();
    await page.waitForSelector('.season-modal', { timeout: 20_000 });
}

export const closeSeasons = page => page.locator('.season-modal .close-button').click();

/** Runs something that reloads the page, and waits for it to be back. */
export async function reloading(page, act) {
    await page.evaluate(() => { window.__sameLoad = true; });
    await act();
    await expect.poll(() => page.evaluate(() => !window.__sameLoad).catch(() => false), { timeout: 60_000 }).toBe(true);
    await settled(page);
}

export async function reload(page) {
    await page.reload();
    await settled(page);
}

/** Starts, or enters, a season from the Seasons screen. Returns its year. */
export async function rollOver(page, year = null) {
    await openSeasons(page);
    const button = page.locator('.season-modal').getByRole('button', { name: 'Roll over' });
    await expect(button, '"Viewe should be able to create new season for themselves!"').toBeVisible({ timeout: 10_000 });
    // Empty until the season the screen offers to follow has loaded.
    await expect(page.locator('#season-year')).not.toHaveValue('', { timeout: 30_000 });
    if (year) await page.locator('#season-year').fill(String(year));
    const wanted = Number(await page.locator('#season-year').inputValue());
    await reloading(page, () => button.click());
    return wanted;
}

export async function rollBack(page) {
    await openSeasons(page);
    await page.locator('.season-modal').getByRole('button', { name: /^Roll back to/ }).click();
    await reloading(page, () => page.locator('.season-modal').getByRole('button', { name: /^Leave/ }).click());
}

/** Looks at another season from the list. */
export async function view(page, year) {
    await openSeasons(page);
    await reloading(page, () => page.locator('.season-row', { hasText: String(year) }).locator('.season-open').first().click());
}

export async function seasonRows(page) {
    await openSeasons(page);
    await expect(page.locator('.season-row').first()).toBeVisible({ timeout: 30_000 });
    const rows = await page.locator('.season-row').allInnerTexts();
    await closeSeasons(page);
    return rows.map(r => r.replace(/\s+/g, ' '));
}

export const row = (page, name) => page.locator('.sg-row', { hasText: name }).first();

export async function addPlayers(page, names) {
    await page.getByRole('button', { name: '+ Add Players' }).click();
    const modal = page.locator('.add-prospects');
    for (let i = 0; i < names.length; i += 1) {
        await modal.getByPlaceholder('Player name').nth(i).fill(names[i]);
        await modal.getByPlaceholder('e.g. EDGE').nth(i).fill('QB');
        await modal.getByPlaceholder('e.g. EDGE').nth(i).press('Enter');
        await expect(modal.getByPlaceholder('Player name').nth(i + 1)).toBeFocused();
    }
    await modal.getByRole('button', { name: /^Review/ }).click();
    await modal.getByRole('button', { name: /to board$/ }).click();
    for (const name of names) await expect(row(page, name)).toBeVisible({ timeout: 20_000 });
}

const card = page => page.locator('.side-panel.right-panel');
const roundField = page => card(page).getByRole('spinbutton', { name: 'Round', exact: true });

/** A second click on the open row would close its card. */
export async function openCard(page, name) {
    const line = row(page, name);
    if (!/\bselected\b/.test(await line.getAttribute('class') ?? '') || !await roundField(page).count()) await line.click();
    if (!await roundField(page).count()) await line.click();
}

export async function tag(page, name) {
    await openCard(page, name);
    const avoid = card(page).locator('.scouting-tag-btn', { hasText: 'Avoid' });
    await avoid.click();
    await expect(avoid).toHaveClass(/active/);
}

export async function place(page, name, round) {
    await openCard(page, name);
    await roundField(page).fill(String(round));
    await roundField(page).blur();
    await expect(row(page, name)).not.toContainText('???', { timeout: 20_000 });
}

export async function expectRound(page, name, round) {
    await openCard(page, name);
    await expect(roundField(page)).toHaveValue(String(round));
}

export const expectTagged = (page, name) => expect(row(page, name).getByTitle('Avoid')).toBeVisible();

/** Drafts him from the list. Not one the test places: a drafted player's round is locked. */
export const draft = (page, name) => page.locator('.left-panel .player-card:not(.drafted)', { hasText: name }).first().click();

export async function submitBoard(page, label) {
    await more(page, 'New Board…');
    const fields = page.locator('.modal-overlay input.text-input');
    await fields.first().fill(label);
    await fields.nth(1).fill('A Visitor');
    await page.getByRole('button', { name: 'Create Board', exact: true }).click();
}

/** Past three boards the personal ones share a menu, named for the one showing. */
export const listed = (page, label) => board(page).getByRole('button', { name: new RegExp(`^${label}( ▾)?$`) });

export async function newBoard(page, label) {
    await submitBoard(page, label);
    await expect(listed(page, label)).toHaveCount(1, { timeout: 20_000 });
}

/** "1 local ones only": your own board can be renamed, a published one cannot. */
export async function renamesOnlyOwn(page) {
    const offered = async () => {
        await page.locator('.top-panel').getByRole('button', { name: /^More/ }).click();
        const count = await page.getByRole('menuitem', { name: 'Rename Board…' }).count();
        await page.keyboard.press('Escape');
        return count;
    };
    for (const published of ['Consensus', 'Dan']) {
        await boardOption(page, published).click();
        expect(await offered(), `"1 local ones only": ${published} is published`).toBe(0);
    }
    await newBoard(page, 'Mine');
    expect(await offered(), '"1 local ones only": a board made here').toBe(1);
    await more(page, 'Rename Board…');
    const dialog = page.locator('.rv-inline-dialog');
    await dialog.getByRole('textbox').fill('Renamed');
    await dialog.getByRole('button', { name: 'Rename', exact: true }).click();
    await expect(listed(page, 'Renamed')).toHaveCount(1);
    await reload(page);
    await expect(listed(page, 'Renamed')).toHaveCount(1, { timeout: 30_000 });
}

/** What this browser holds over the published data, where a build keeps that apart. */
export const ownLayer = (page, store) => inStore(page, 
    name => JSON.parse(localStorage.getItem(`db_own_${name}_v1`) ?? '{}').mine ?? {}, store,
);
