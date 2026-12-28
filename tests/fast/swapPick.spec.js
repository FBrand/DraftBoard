import { test, expect } from '@playwright/test';
import { openWarm, gotoTab } from './helpers';
import { ownBoard } from '../support/header';
import { draftAlone, ownPicks } from '../support/ownDraft';
import { inStore } from '../support/kept';

const holder = async (page, pick) => (await ownPicks(page)).filter(p => p.pickNumber === pick).map(p => p.name);

test('swapping a pick changes who was taken there, and nothing else', async ({ page }) => {
    await openWarm(page, 'scouting', { full: true });
    await ownBoard(page);
    await gotoTab(page, 'draft');
    const headline = page.locator('.pick-info:visible').first();
    await expect(headline).toContainText('DRAFT COMPLETE', { timeout: 30_000 });
    await draftAlone(page);
    const [before] = await holder(page, 3);
    const picked = async () => (await ownPicks(page)).length;
    const count = await picked();

    // On a phone the picks are behind their own button.
    const picksPanel = page.getByRole('button', { name: 'Toggle Picks' });
    if (await picksPanel.isVisible()) await picksPanel.click();
    await page.getByRole('button', { name: 'Swap the player at pick 3', exact: true }).click();
    await page.getByPlaceholder('e.g. John Doe').fill('Swapped Inman');
    await page.getByPlaceholder('e.g. LB').fill('QB');
    await page.getByLabel('Position on this board').fill('edge');
    await page.getByRole('button', { name: 'Swap', exact: true }).click();

    await expect.poll(() => holder(page, 3)).toEqual(['Swapped Inman']);
    expect(await picked()).toBe(count);
    // What this board reads him as is the board's; his own position stays.
    const [his, onBoards] = await inStore(page, () => {
        const [id, record] = Object.entries(JSON.parse(localStorage.getItem('db_players')))
            .find(([, p]) => p.n === 'Swapped Inman');
        return [record.p, Object.keys(localStorage).filter(k => /^db_boards\/.+\/entries$/.test(k))
            .map(k => JSON.parse(localStorage.getItem(k))[id]?.p).filter(Boolean)];
    });
    expect(his).toBe('QB');
    expect(onBoards).toEqual(['EDGE']);
    await page.reload();
    await expect(headline).toContainText('DRAFT COMPLETE', { timeout: 30_000 });
    expect(await holder(page, 3)).toEqual(['Swapped Inman']);
    expect(before).not.toBe('Swapped Inman');
});
