import { expect } from '@playwright/test';

/** The header's drop-downs and its More menu. */
export const board = page => page.getByRole('combobox', { name: 'Board', exact: true });
export const boardOption = (page, name) => board(page).locator('option', { hasText: name });
export const pickBoard = (page, name) => board(page).selectOption({ label: name });
export const showing = (page, name) => expect(board(page).locator('option:checked')).toHaveText(name, { timeout: 30_000 });

export const openMore = page => page.locator('.top-panel').getByRole('button', { name: /^More/ }).click();
export const moreItem = (page, name) => page.getByRole('menuitem', { name });
export async function more(page, name) {
    await openMore(page);
    await moreItem(page, name).click();
}
