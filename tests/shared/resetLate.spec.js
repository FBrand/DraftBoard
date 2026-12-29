/** What the lead does must not be taken back by a change that arrives before it is drawn. */
import { collection, patch, put } from './emulator.mjs';
import { test, expect, open } from './harness';
import { more } from '../support/header';

// X (R): stays until unit tests can draw components; its fault sits in the drawing.
test('a reset holds when another change arrives before the page has drawn it', async ({ browser }) => {
    const [season] = Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026);
    await put('settings/show', { s: season });
    const drafted = async () => Object.values(await collection('players')).filter(p => p.y === 2026 && p.k != null).length;
    expect(await drafted()).toBeGreaterThan(0);
    const other = Object.entries(await collection('players')).find(([, p]) => p.k == null && p.z?.includes(season))[0];

    const { page } = await open(browser, { email: 'lead@example.com' });
    await more(page, 'Run official Draft');
    await expect(page.locator('.lead-control')).toContainText('You are leading', { timeout: 30_000 });
    await more(page, /Reset Draft/);
    await page.getByLabel('Back up first').uncheck();
    // As on a busy machine: what React has to draw, it draws 2 seconds later.
    await page.evaluate(() => {
        const send = MessagePort.prototype.postMessage;
        MessagePort.prototype.postMessage = function late(...a) {
            if (a[0] === null) setTimeout(() => send.apply(this, a), 2000);
            else send.apply(this, a);
        };
    });
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    for (let i = 1; i <= 8; i += 1) {
        await page.waitForTimeout(250);
        await patch(`players/${other}`, { m: i });
    }
    await expect.poll(drafted, { timeout: 20_000 }).toBe(0);
});
