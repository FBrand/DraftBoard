/**
 * Rows M8 to M10 for somebody who has used the app before: their author record already says which season
 * they look at (`v`), which a new expert's does not. Choosing a season has to move it with `w`.
 */
import { collection, patch, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded, openSeasons, reloads } from '../../shared/harness';
import { more } from '../../support/header';

const ME = 'second@example.com';
const OTHER = 'other@example.com';
const year = page => page.locator('#season-year');
const rollButton = page => page.getByRole('button', { name: /Roll over/i });
const banner = page => page.locator('.season-banner', { hasText: 'is here to look at' });
const seasons = async () => Object.entries(await collection('seasons')).map(([id, s]) => ({ id, ...s }));
const yearOf = async id => (await seasons()).find(s => s.id === id)?.y ?? null;
/* Where one works (w) and what one looks at (v), as years; nothing looked at apart counts as w. */
const stands = async (uid) => {
    const me = (await collection('authors'))[uid];
    return [await yearOf(me.w), await yearOf(me.v ?? me.w)];
};
/** The database takes a write a moment longer; reads are as quick as ever. */
const slowWrites = page => page.route(/(Write|commit)/i, async (route) => {
    await new Promise(r => setTimeout(r, 1500));
    await route.continue().catch(() => {});
});

/** An expert who has once chosen a season to look at. */
async function used(browser, email = ME) {
    const s = (await seasons()).find(x => x.y === 2026).id;
    await put('settings/show', { s });
    const it = await open(browser, { email });
    await it.page.waitForTimeout(3000);
    await patch(`authors/${it.uid}`, { v: s });
    await it.page.reload();
    await loaded(it.page, email);
    return it;
}
async function rollInto(page, email, y, slow) {
    await openSeasons(page);
    await year(page).fill(String(y));
    if (slow) await slowWrites(page);
    await reloads(page, email, () => rollButton(page).click());
    await page.waitForTimeout(5000);
}
async function arrived(it, y) {
    await expect.soft(banner(it.page)).toHaveCount(0);
    expect.soft(await stands(it.uid)).toEqual([y, y]);
    await more(it.page, 'Run official Draft');
    await expect.poll(async () => {
        const mine = Object.entries(await collection('draft_state')).filter(([, d]) => d.o === it.uid).map(([id]) => id);
        return (await Promise.all(mine.map(yearOf))).join();
    }, { timeout: 30_000 }).toBe(String(y));
}

for (const slow of [false, true]) {
    const how = slow ? 'though the write is slow' : 'at usual speed';
    test(`M9 happy: a used account rolls over and is in the new season, ${how}`, { tag: ['@SPECS:seasons', '@GUIDE:seasons', '@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const it = await used(browser);
        await rollInto(it.page, ME, 2031, slow);
        await arrived(it, 2031);
    });
    test(`M8 happy: a used account chooses "Work in 2031" and is there, ${how}`, { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:seasons', '@GUIDE:seasons', '@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const first = await used(browser, OTHER);
        await rollInto(first.page, OTHER, 2031);
        const it = await used(browser);
        await openSeasons(it.page);
        if (slow) await slowWrites(it.page);
        await reloads(it.page, ME, () => it.page.getByRole('button', { name: 'Work in 2031' }).click());
        await it.page.waitForTimeout(5000);
        await arrived(it, 2031);
    });
    test(`M10 happy: a used account rolls back and is in the old season, ${how}`, { tag: ['@SPECS:seasons', '@GUIDE:seasons', '@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const it = await used(browser);
        await rollInto(it.page, ME, 2031);
        await openSeasons(it.page);
        await it.page.getByRole('button', { name: /^Roll back to/ }).click();
        if (slow) await slowWrites(it.page);
        await reloads(it.page, ME, () => it.page.getByRole('button', { name: /^Leave \d{4}$/ }).click());
        await it.page.waitForTimeout(5000);
        await arrived(it, 2026);
    });
}
