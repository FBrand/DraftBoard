import { collection } from './emulator.mjs';
import { test, expect, pick } from './harness';
import { DB, freshDraft, lead } from './draftSetup';

const LEAD = 'lead@example.com';
const taken = async () => Object.values(await collection('players')).filter(p => p.y === 2026 && p.k != null).length;
const bar = page => page.locator('.sync-status');

test('a pick made without a connection is called unsaved, and sent after a reload without a click', async ({ browser }) => {
    test.setTimeout(240_000);
    await freshDraft();
    const { page } = await lead(browser, LEAD);
    await page.route(DB, route => route.abort());
    await page.context().setOffline(true);
    await pick(page);
    await expect(bar(page)).toContainText('DB connection lost, ');
    await expect(bar(page)).toContainText('unsaved change');
    await expect(bar(page).getByRole('button', { name: 'Save to a file' })).toBeVisible();

    // The app's own files are back, the database not yet: the page starts without its access checked.
    await page.context().setOffline(false);
    await page.reload({ waitUntil: 'commit' });
    await expect(bar(page)).toContainText('unsaved', { timeout: 60_000 });
    expect(await taken()).toBe(0);

    await page.unroute(DB);
    await page.context().setOffline(true);
    await page.context().setOffline(false);
    await expect.poll(taken, { timeout: 90_000 }).toBe(1);
});
