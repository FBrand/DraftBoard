import { collection } from './emulator.mjs';
import { test, expect, open } from './harness';
import { pickBoard as choose, openMore, moreItem, more } from '../support/header';
import { inStore } from '../support/kept';

/** Who may change what, as the screen has it. The database's half is in tests/rules. */
const entriesOf = async (slug) => {
    const [id] = Object.entries(await collection('boards')).find(([, b]) => b.g === slug);
    return collection(`boards/${id}/entries`);
};
const seasonsMenu = async (page) => {
    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: /Seasons/i }).click();
    await expect(page.locator('.season-modal')).toBeVisible();
};
const pickBoard = async (page, name) => {
    await choose(page, name);
    await page.locator('.sg-row', { hasText: 'Fernando Mendoza' }).first().click({ timeout: 30_000 });
    await expect(page.locator('.side-panel.right-panel')).toContainText('Fernando Mendoza');
};

test('a viewer may start a season of their own, and is not offered the show', async ({ browser }) => {
    const { page } = await open(browser);
    await seasonsMenu(page);
    await expect(page.locator('.season-row')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Roll over' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Make it the show/i })).toHaveCount(0);
});

test('an expert changes nothing on a board nobody holds, until claiming it', async ({ browser }) => {
    const email = 'claims@example.com';
    const { page } = await open(browser, { view: 'scouting', email });
    const panel = page.locator('.side-panel.right-panel');
    const like = panel.getByRole('button', { name: /Avoid/ }).first();
    const before = JSON.stringify(await entriesOf('dan'));

    await pickBoard(page, 'Dan');
    if (await like.count() && await like.isEnabled()) await like.click();
    await page.waitForTimeout(1500);
    expect(JSON.stringify(await entriesOf('dan'))).toBe(before);
    const own = await inStore(page, () => localStorage.getItem('db_own_firebase_v1') ?? '');
    expect(own, 'kept privately, where it looks published').not.toContain('/entries');

    await more(page, /Claim This Board/i);
    await openMore(page);
    await expect(moreItem(page, /Claim This Board/i)).toHaveCount(0, { timeout: 20_000 });
    await page.keyboard.press('Escape');
    await like.click();
    await expect.poll(async () => JSON.stringify(await entriesOf('dan')), { timeout: 20_000 }).not.toBe(before);
});

test('somebody whose access could not be checked is told so before their work goes nowhere', async ({ browser }) => {
    const { page } = await open(browser, { view: 'roster' });
    await page.waitForSelector('.rv-slot-name', { timeout: 40_000 });
    // The database cannot be reached, so the invitation cannot be read.
    await page.route(/127\.0\.0\.1:8081/, route => route.abort());
    await page.evaluate(() => globalThis.__testSignIn({ email: 'unchecked@example.com' }));
    await expect(page.locator('.view-tabbar-actions')).toContainText(/could not confirm/i, { timeout: 60_000 });

    await expect(page.getByText(/has not been checked yet/i)).toBeVisible();
});
