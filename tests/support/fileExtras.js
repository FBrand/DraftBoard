/** What a backup also holds, beside boards, roster and draft: a remark and a free agency chart. */
import { expect } from '@playwright/test';
import { row } from './viewer';

export const NAME = 'Fernando Mendoza';
export const SAID = 'Said before the file';

export const card = page => page.locator('.side-panel.right-panel');

/** His card on Scouting. Clicked only while closed: a click on the open row closes it. */
export async function openHim(page) {
    await expect(row(page, NAME)).toBeVisible();
    if (!await card(page).getByText(NAME).count()) await row(page, NAME).click();
    await expect(card(page)).toContainText(NAME);
}

/** Opens him with the remarks showing: on a board or season one only reads, that takes the pencil. */
export async function openRemarks(page) {
    await openHim(page);
    const field = card(page).getByPlaceholder(/Add strength/i);
    const pencil = card(page).getByRole('button', { name: /^Edit (name|this take)/ }).first();
    await expect(field.or(pencil).first()).toBeVisible();
    if (!await field.count()) await pencil.click();
    return field;
}

export async function remark(page, text) {
    const field = await openRemarks(page);
    await field.fill(text);
    await field.press('Enter');
    await expect(card(page).getByText(text)).toBeVisible();
}

/** The top choices of the first free agency row; an older season shows them without the buttons. */
export const spots = page => page.locator('.roster-grid .rv-row-cell:not(.rv-pos-cell)').first().locator('.rv-slot');

/** One spot more in that row. Returns how many there are now. */
export async function addSpot(page) {
    await expect(spots(page).first()).toBeVisible();
    const before = await spots(page).count();
    await page.locator('.rv-pos-ctrl').first().getByRole('button', { name: '+' }).click();
    await expect(spots(page)).toHaveCount(before + 1);
    return before + 1;
}
