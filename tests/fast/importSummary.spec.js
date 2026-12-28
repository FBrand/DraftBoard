import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';
import { inStore } from '../support/kept';

/**
 * A board started from a CSV is a proposal: every row is reviewed, and nobody is
 * created or placed until it is confirmed.
 */
test('scouting: creating a board from a CSV reviews every row before writing', async ({ page }) => {
    await openWarm(page, 'scouting');
    await page.waitForSelector('.sg-row', { timeout: 45_000 });

    const csv = [
        'group,name,position,evaluation',
        '1.1,Fernando Mendoza,QB,• Said in the file',
        // His record says EDGE; this board has him inside.
        '1.2,Arvell Reese,DL',
        '2.1,Completely Unknown Person,WR',
    ].join('\n');
    const known = () => inStore(page, () => (localStorage.getItem('db_players') || '').includes('Completely Unknown Person'));

    await page.locator('button').filter({ hasText: /^More/ }).first().click();
    await page.locator('[role="menuitem"], .app-menu-item').filter({ hasText: /New Board/i }).first().click();
    await page.locator('.modal-overlay input.text-input, [role="dialog"] input').first().fill('Summary Test');
    await page.getByLabel('Start From').selectOption('csv');
    await page.locator('.modal-overlay input[type="file"], [role="dialog"] input[type="file"]')
        .first().setInputFiles({ name: 'board.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await page.locator('button').filter({ hasText: /^Create Board$/ }).first().click();

    const dialog = page.locator('.modal-content.add-prospects');
    await expect(dialog.locator('.ap-item')).toHaveCount(3);
    expect(await known(), 'created before anybody confirmed him').toBe(false);

    // The two the class knows have to be said to be who they are.
    for (const name of ['Fernando Mendoza', 'Arvell Reese']) {
        await dialog.locator('.review-candidate .up-match', { hasText: name }).click();
    }
    const reese = dialog.locator('.ap-item').filter({ has: page.locator('input[value="Arvell Reese"]') });
    await expect(reese.getByLabel('Position', { exact: true })).toHaveValue('EDGE');
    await expect(reese.getByLabel('Position on this board')).toHaveValue('DL');
    await dialog.getByRole('button', { name: /to board$/ }).click();
    await expect(dialog).toBeHidden();

    await expect.poll(known).toBe(true);
    const placed = await inStore(page, () => {
        const [board] = Object.entries(JSON.parse(localStorage.getItem('db_boards'))).find(([, b]) => b.l === 'Summary Test');
        return Object.keys(JSON.parse(localStorage.getItem(`db_boards/${board}/entries`))).length;
    });
    expect(placed).toBe(3);

    // What the file says about a player is on him once the board is there.
    const remarks = () => inStore(page, () => Object.keys(localStorage)
        .filter(k => /^db_evaluations\/.+\/remarks$/.test(k))
        .map(k => localStorage.getItem(k)).join(''));
    await expect.poll(remarks).toContain('Said in the file');
});
