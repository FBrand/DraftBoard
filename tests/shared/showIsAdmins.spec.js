import { put, collection } from './emulator.mjs';
import { test, expect, open, signIn, openSeasons } from './harness';

/** Only an admin is offered to move the show, however they came to be signed in. */
const admin = 'boss@example.com', plain = 'plain@example.com';
const offer = page => page.getByRole('button', { name: /Make it the show/i });
const secondSeason = () => put('seasons/s_second', { y: 2027, t: 'open' });

test('an admin moves the show: coming back signed in, and signing in on an open page', async ({ browser }) => {
    await put(`admins/${admin}`, { addedBy: 'test-harness' });
    await secondSeason();

    const { page: back } = await open(browser, { email: admin });
    await openSeasons(back);
    await expect.soft(offer(back), 'signed in when the page loaded').toHaveCount(1, { timeout: 15_000 });

    const { page: fresh } = await open(browser);
    await signIn(fresh, admin);
    await openSeasons(fresh);
    await expect(offer(fresh), 'signed in on the open page').toHaveCount(1, { timeout: 15_000 });
});

test('an expert who is no admin is not offered it, and cannot take the show\'s season down', async ({ browser }) => {
    await secondSeason();
    await put('settings/show', { s: 's_second', f: 's_second', by: 'x', at: 'x' });
    const { page } = await open(browser, { email: plain });
    await openSeasons(page);
    await expect(offer(page)).toHaveCount(0);
    const charts = Object.keys(await collection('seasons/s_second/charts/rosterState/scopes/official/rows')).length;
    await page.getByRole('button', { name: /Roll ?back|Go back/i }).first().click();
    await page.locator('.modal-overlay, [role=dialog]').last().getByRole('button', { name: /Roll ?back|Go back|Leave|Remove|Scrap/i }).last().click();
    await expect(page.getByText('only an admin can remove it')).toBeVisible({ timeout: 15_000 });
    expect((await collection('seasons')).s_second.t).toBe('open');
    expect(Object.keys(await collection('seasons/s_second/charts/rosterState/scopes/official/rows')).length).toBe(charts);
});
