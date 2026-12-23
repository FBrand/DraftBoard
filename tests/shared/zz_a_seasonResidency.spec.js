import { test, expect } from '@playwright/test';
import { collection, signInAsExpert, emulatorUp } from './emulator.mjs';

/**
 * Named to run last: it leaves the emulator in a new season.
 *
 * A new season must load the players it uses and no others: a listener bills a
 * read per player it holds.
 */
test('after a rollover the app holds only the new season\'s players', async ({ page }) => {
    test.skip(!await emulatorUp(), 'Firestore emulator not running — npm run emulator');
    // Never the real project, whatever the build was pointed at.
    await page.route(/^https:\/\/(firestore|identitytoolkit|securetoken)\.googleapis\.com/, r => r.abort());
    const logs = [];
    page.on('console', m => logs.push(m.text()));
    await page.addInitScript(() => { window.__DB_TRACE = true; });

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.view-tabbar', { timeout: 60_000 });
    await signInAsExpert(page, 'harness@example.com');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.view-tabbar', { timeout: 60_000 });
    expect(logs.join('\n')).toContain('Firestore: emulator at');
    const held = () => logs.filter(l => /\[trace\] (read|snapshot) players /.test(l)).map(l => +l.split(' x')[1]);

    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    // Appears once the session is known, and shifts the entries under it.
    await expect(page.getByRole('menuitem', { name: /Manage Experts/i })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('menuitem', { name: /Seasons/i }).click();
    await page.locator('#season-year').fill('2027');
    await page.getByRole('button', { name: /Roll over/i }).click();
    await expect.poll(async () => Object.values(await collection('seasons')).find(s => s.y === 2027)?.m,
        { timeout: 40_000 }).toBe(true);
    await page.waitForTimeout(5000);

    const season = Object.entries(await collection('seasons')).find(([, s]) => s.y === 2027)[0];
    const used = Object.values(await collection('players')).filter(p => p.z?.includes(season)).length;
    expect(used).toBeGreaterThan(50);

    logs.length = 0;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.view-tabbar', { timeout: 60_000 });
    await expect.poll(() => held().length, { timeout: 30_000 }).toBeGreaterThan(0);
    await page.waitForTimeout(3000);
    expect(Math.max(...held()), `players held: ${held()}; used by the season: ${used}`).toBe(used);
});
