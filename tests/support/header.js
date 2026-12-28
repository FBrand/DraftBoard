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

/** A visitor changes only their own boards: copies the one on screen in Scouting and shows the copy. */
export async function ownBoard(page, label = 'Mine') {
    await expect(page.locator('.sg-row').first()).toBeVisible({ timeout: 45_000 });
    await more(page, 'Copy this board…');
    await page.getByLabel('Board Name').fill(label);
    await page.getByRole('button', { name: 'Create Board', exact: true }).click();
    await expect(page.locator('.new-board')).toHaveCount(0, { timeout: 30_000 });
}

/** Past three boards the personal ones share a menu, named for the one showing. */
export async function pickPersonal(page, name) {
    await board(page).getByRole('button', { name: /▾$/ }).click();
    await page.getByRole('menuitem', { name, exact: true }).click();
}

export async function openBackup(page) {
    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: 'Backup…' }).click();
}

/** Downloads from the Backup window, saves it where asked and closes the window. */
export async function downloadBackup(page, path) {
    await openBackup(page);
    const download = page.waitForEvent('download', { timeout: 90_000 });
    await page.locator('.backup-dialog').getByRole('button', { name: 'Download backup' }).click();
    await (await download).saveAs(path);
    await page.locator('.backup-dialog').getByRole('button', { name: 'Close' }).click();
    return path;
}

export async function importBackup(page, file) {
    await openBackup(page);
    const chooser = page.waitForEvent('filechooser');
    await page.locator('.backup-dialog').getByRole('button', { name: 'Import backup' }).click();
    await (await chooser).setFiles(file);
}
