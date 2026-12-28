import { collection, patch } from './emulator.mjs';
import { test, expect, open } from './harness';
import { moreItem, openMore, pickBoard } from '../support/header';

// X (L): stays until there is a backend with a sign-in and no database.
test('a board another expert gives up while the page is open can be claimed', async ({ browser }) => {
    const other = (await open(browser, { view: 'scouting', email: 'dan@example.com' })).uid;
    const [dan] = Object.entries(await collection('boards')).find(([, b]) => b.l === 'Dan');
    await patch(`boards/${dan}`, { o: other });
    const { page } = await open(browser, { view: 'scouting', email: 'lead@example.com' });
    await pickBoard(page, 'Dan');
    await openMore(page);
    await expect(moreItem(page, /New Board/)).toBeVisible();
    await expect(moreItem(page, /Claim This Board/)).toHaveCount(0);
    await patch(`boards/${dan}`, { o: null });
    await expect(moreItem(page, /Claim This Board/)).toBeVisible();
});
