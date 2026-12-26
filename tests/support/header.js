import { expect } from '@playwright/test';

/** The header's switchers (whose board, roster, free agency) and its More menu. */
export const switcher = (page, name) => page.getByRole('group', { name, exact: true });
export const board = page => switcher(page, 'Board');
export const boardOption = (page, name) => board(page).getByRole('button', { name, exact: true });
export const pickBoard = (page, name) => boardOption(page, name).click();
export const showing = (page, name) => expect(board(page).locator('.switcher-btn.active')).toHaveText(name, { timeout: 30_000 });

export const openMore = page => page.locator('.top-panel').getByRole('button', { name: /^More/ }).click();
export const moreItem = (page, name) => page.getByRole('menuitem', { name });
export async function more(page, name) {
    await openMore(page);
    await moreItem(page, name).click();
}
