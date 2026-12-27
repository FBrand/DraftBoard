import { test, expect, open } from './harness';
import { more, pickBoard, board } from '../support/header';
import { tab } from '../support/viewer';

const GOLD = 'rgb(255, 184, 28)';

/** "visibility should have your yellow style everywhere, owner the older white one." */
// X (L): stays until there is a backend with a sign-in and no database.
test('who can see something is gold, whose it is and "Group by" are not', async ({ browser }) => {
    test.setTimeout(180_000);
    const { page } = await open(browser, { view: 'scouting', email: 'lead@example.com' });
    const chosen = group => group.locator('.switcher-btn.active');
    await pickBoard(page, 'Dan');
    await more(page, /Claim This Board/);
    await expect(page.getByLabel('Who can see this board')).toHaveCSS('color', GOLD, { timeout: 30_000 });
    await expect(page.getByLabel('Group by')).not.toHaveCSS('color', GOLD);
    await expect(chosen(board(page))).not.toHaveCSS('color', GOLD);
    for (const [view, kind] of [['roster', 'roster'], ['fa', 'free agency']]) {
        await tab(page, view);
        await expect(page.getByLabel(`Who can see your ${kind}`)).toHaveCSS('color', GOLD, { timeout: 30_000 });
        await expect(chosen(page.getByRole('group', { name: `Whose ${kind}`, exact: true }))).not.toHaveCSS('color', GOLD);
    }
    await tab(page, 'scouting');
    await more(page, 'New Board…');
    await page.locator('.modal-overlay input.text-input').nth(1).fill('Ann');
    await expect(page.locator('.modal-overlay select')).toHaveCSS('color', GOLD);
});
