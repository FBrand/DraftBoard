import { collection } from './emulator.mjs';
import { test, expect, open, loaded, openSeasons, reloads, rollOver } from './harness';

/**
 * Two experts and one new season: neither moves the other, the season and the
 * shared board exist once, and scrapping waits for the last one out.
 */
const DAN = 'dan-two@example.com';
const RYAN = 'ryan-two@example.com';

const roll = async (page, email) => {
    await page.getByRole('button', { name: /Roll back to/i }).click();
    await reloads(page, email, () => page.getByRole('button', { name: /^Leave /i }).click());
};
const byYear = async year => Object.entries(await collection('seasons')).filter(([, s]) => s.y === year);
const boardsIn = async season => Object.values(await collection('boards')).filter(b => b.s === season);
const worksIn = async uid => (await collection('authors'))[uid].w;

test('two experts share a new season without moving each other', async ({ browser }) => {
    test.setTimeout(240_000);
    const [dan, ryan] = await Promise.all([open(browser, { email: DAN }), open(browser, { email: RYAN })]);
    const ryanStarts = await worksIn(ryan.uid);

    await rollOver(dan.page, DAN, 2031);
    await expect.poll(() => worksIn(dan.uid), { timeout: 30_000 }).toBe('s_2031');
    // The show has not moved, and neither has Ryan.
    expect((await collection('settings')).show.s).not.toBe('s_2031');
    expect(await worksIn(ryan.uid)).toBe(ryanStarts);

    await ryan.page.reload();
    await loaded(ryan.page, RYAN);
    await openSeasons(ryan.page);
    await expect(ryan.page.locator('.season-row', { hasText: '2031' })).toContainText('read-only');
    await reloads(ryan.page, RYAN, () => ryan.page.getByRole('button', { name: 'Work in 2031' }).click());
    await expect.poll(() => worksIn(ryan.uid), { timeout: 30_000 }).toBe('s_2031');

    expect(await byYear(2031)).toHaveLength(1);
    const boards = await boardsIn('s_2031');
    expect(boards.filter(b => !b.a)).toHaveLength(1);
    expect(boards.map(b => b.o).filter(Boolean).sort()).toEqual([dan.uid, ryan.uid].sort());

    // Dan leaves: Ryan is still there, so the season stays.
    await openSeasons(dan.page);
    await roll(dan.page, DAN);
    expect((await byYear(2031))[0][1].t).not.toBe('scrapped');

    // Ryan leaves last: now it is scrapped, and nothing is deleted.
    await openSeasons(ryan.page);
    await roll(ryan.page, RYAN);
    await expect.poll(async () => (await byYear(2031))[0][1].t, { timeout: 30_000 }).toBe('scrapped');
    expect(await boardsIn('s_2031')).toHaveLength(boards.length);
    await openSeasons(ryan.page);
    await expect(ryan.page.locator('.season-row', { hasText: '2031' })).toHaveCount(0);

    // Starting it again brings the same season and boards back.
    await ryan.page.locator('#season-year').fill('2031');
    await reloads(ryan.page, RYAN, () => ryan.page.getByRole('button', { name: /Roll over/i }).click());
    await expect.poll(async () => (await byYear(2031))[0][1].t, { timeout: 30_000 }).toBe('open');
    expect(await byYear(2031)).toHaveLength(1);
    expect(await boardsIn('s_2031')).toHaveLength(boards.length);
});
