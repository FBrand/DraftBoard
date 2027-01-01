/** Every window's × and the dimmed page around it: they close it and write nothing. */
import { collection, put } from '../../shared/emulator.mjs';
import { test, expect, open, openSeasons } from '../../shared/harness';
import { more, openBackup, ownBoard } from '../../support/header';

const ME = 'second@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const kept = async () => JSON.stringify(await Promise.all(['players', 'boards', 'settings', 'seasons'].map(collection)));
const manage = async (page, name) => {
    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name, exact: true }).click();
};

/* name, screen, how it opens, the window, whether the page around it closes it, tags */
const WINDOWS = [
    ['Backup', 'draft', openBackup, '.backup-dialog', true, ['backup']],
    ['Manage Experts', 'draft', p => manage(p, 'Manage Experts'), '.modal-content:has(h2:text-is("Manage Experts"))', true, ['sign-in']],
    ['Seasons', 'draft', openSeasons, '.season-modal', true, ['seasons']],
    ['Your name', 'draft', p => manage(p, 'Your Name'), '.modal-content:has(h2:text-is("Your name"))', true, ['sign-in']],
    ['Settings', 'scouting', p => more(p, 'Settings'), '.modal-content:has(h2:text-is("Settings"))', true, ['settings']],
    ['New Board', 'scouting', p => more(p, 'New Board'), '.new-board', true, ['boards']],
    ['Add Prospects', 'scouting', p => p.getByRole('button', { name: '+ Add Players' }).click(), '.add-prospects', true, ['add-players']],
    ['Update Your Picks', 'draft', async p => { await more(p, 'Run private Draft'); await more(p, 'Update Our Picks'); },
        '.modal-content:has(h2:text-is("Update Your Picks"))', false, ['draft']],
    ['Draft Unranked Player', 'draft', async p => { await more(p, 'Run private Draft'); await p.getByRole('button', { name: '+ Draft Unranked Player' }).click(); },
        '.modal-content:has(.picks-form)', true, ['add-players', 'draft']],
    ['Paste depth chart source', 'roster', p => more(p, 'Paste Depth Chart Source'), '.roster-paste-box', true, ['files']],
];

for (const [name, view, how, box, outside, groups] of WINDOWS) {
    const tag = groups.flatMap(g => [`@SPECS:${g}`, `@GUIDE:${g}`]);
    test.describe(`W1 window "${name}"`, () => {
        async function opened(browser) {
            await put('settings/show', { s: await season() });
            const { page } = await open(browser, { view, email: ME });
            await page.setViewportSize({ width: 1600, height: 1200 });
            await page.waitForTimeout(3000);
            await how(page);
            await expect(page.locator(box)).toBeVisible({ timeout: 30_000 });
            await page.waitForTimeout(1500);
            return { page, window_: page.locator(box), before: await kept() };
        }
        const unchanged = async (page, before) => {
            await page.waitForTimeout(2000);
            expect(await kept()).toBe(before);
        };
        test('happy: × closes it and nothing is written', { tag }, async ({ browser }) => {
            const { page, window_, before } = await opened(browser);
            await window_.locator('.close-button, .close-btn').first().click();
            await expect(window_).toHaveCount(0);
            await unchanged(page, before);
        });
        test('bad: its Cancel closes it and writes nothing', { tag }, async ({ browser }) => {
            const { page, window_, before } = await opened(browser);
            const cancel = window_.getByRole('button', { name: 'Cancel', exact: true });
            test.skip(!await cancel.count(), 'this window has no Cancel button');
            await cancel.click();
            await expect(window_).toHaveCount(0);
            await unchanged(page, before);
        });
        test('bad: a click on the window itself does not close it', { tag }, async ({ browser }) => {
            const { page, window_, before } = await opened(browser);
            await window_.locator('h2').first().click();
            await page.waitForTimeout(500);
            await expect(window_).toBeVisible();
            await unchanged(page, before);
        });
        test(`bad: a click beside it ${outside ? 'closes it' : 'leaves it open'} and writes nothing`, { tag }, async ({ browser }) => {
            const { page, window_, before } = await opened(browser);
            await page.mouse.click(5, 600);
            await expect(window_).toHaveCount(outside ? 0 : 1);
            await unchanged(page, before);
        });
    });
}
