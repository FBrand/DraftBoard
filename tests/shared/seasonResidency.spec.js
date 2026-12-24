import { collection } from './emulator.mjs';
import { test, expect, open, loaded, rollOver } from './harness';

/**
 * A new season must load the players it uses and no others: a listener bills a
 * read per player it holds.
 */
test('after a rollover the app holds only the new season\'s players', async ({ browser }) => {
    const email = 'harness@example.com';
    const { page, traces } = await open(browser, { email });
    expect(traces.join('\n')).toContain('Firestore: emulator at');
    const held = () => traces.filter(l => /\[trace\] (read|snapshot) players /.test(l)).map(l => +l.split(' x')[1]);

    await rollOver(page, email, 2027);
    await expect.poll(async () => (await collection('seasons')).s_2027?.m, { timeout: 40_000 }).toBe(true);
    await expect(page.locator('.sync-status')).toHaveCount(0, { timeout: 30_000 });

    const players = Object.values(await collection('players'));
    const used = players.filter(p => p.z?.includes('s_2027')).length;
    expect(used).toBeGreaterThan(50);
    expect(used, 'every player is in use, so this proves nothing').toBeLessThan(players.length);

    traces.length = 0;
    await page.reload({ waitUntil: 'commit' });
    await loaded(page, email);
    await expect.poll(() => held().length, { timeout: 30_000 }).toBeGreaterThan(0);
    // Long enough for a second, wider read to follow the first.
    await page.waitForTimeout(1500);
    expect(Math.max(...held()), `players held: ${held()}; used by the season: ${used}`).toBe(used);
});
