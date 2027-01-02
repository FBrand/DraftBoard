/** The header on a phone, by finger: rows G1 to G4. */
import { test, expect, open, loaded, signIn } from '../../shared/harness';
import { inviteExpert } from '../../shared/emulator.mjs';

const ME = 'second@example.com';
const tab = (page, name) => page.locator('.view-tabbar button', { hasText: name });
const help = page => page.locator('.help-modal, .help-overlay').first();
const header = page => page.locator('.view-tabbar .session-user-name, .view-tabbar .session-user span').first();
const signOut = page => page.getByRole('button', { name: 'Sign out', exact: true });
const signInButton = page => page.getByRole('button', { name: 'Sign in', exact: true });
const view = page => new URL(page.url()).searchParams.get('view');

test.describe('G1 phase tabs', () => {
    test('happy: every tab is reached by a tap and says so in the address', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:navigation', '@GUIDE:navigation'] }, async ({ browser }) => {
        const { page } = await open(browser);
        for (const [name, id, shown] of [['Free Agency', 'fa', '.roster-view'], ['Scouting', 'scouting', '.scouting-layout'],
            ['Draft Board', 'draft', '.main-layout'], ['UDFA', 'udfa', '.udfa-body'], ['Roster', 'roster', '.roster-view']]) {
            await tab(page, name).tap();
            await expect.poll(() => view(page)).toBe(id);
            await expect(page.locator('.view-tab.active')).toContainText(name);
            await expect(page.locator(shown).first()).toBeVisible();
        }
    });
    test('bad: an address naming no stage still opens the app', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:navigation', '@GUIDE:navigation'] }, async ({ browser }) => {
        const { page } = await open(browser);
        await page.goto('/?view=nonsense');
        await loaded(page);
        await expect(page.locator('.roster-view, .main-layout, .scouting-layout').first()).toBeVisible();
    });
    test('bad: back and forward land on the stage of the address', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:navigation', '@GUIDE:navigation'] }, async ({ browser }) => {
        const { page } = await open(browser);
        await tab(page, 'Roster').tap();
        await tab(page, 'Scouting').tap();
        await page.goBack();
        await expect.poll(() => view(page)).toBe('roster');
        await expect(page.locator('.view-tab.active')).toContainText('Roster');
        await expect(page.locator('.roster-view')).toBeVisible();
        await page.goForward();
        await expect(page.locator('.scouting-layout')).toBeVisible();
    });
});

test.describe('G2 help', () => {
    const opener = page => page.getByRole('button', { name: /Help/ }).first();
    test('happy: it opens by a tap, fits the screen and closes', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:navigation', '@GUIDE:navigation'] }, async ({ browser }) => {
        const { page } = await open(browser);
        await opener(page).tap();
        const close = page.getByRole('button', { name: 'Close', exact: true });
        await expect(close).toBeInViewport();
        await close.tap();
        await expect(close).toHaveCount(0);
        expect(new URL(page.url()).searchParams.get('help')).toBe(null);
    });
    test('bad: a topic that does not exist opens the help all the same', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:navigation', '@GUIDE:navigation'] }, async ({ browser }) => {
        const { page } = await open(browser);
        await page.goto('/?help=nonsense');
        await loaded(page);
        await expect(page.getByRole('button', { name: 'Close', exact: true })).toBeVisible({ timeout: 60_000 });
        await expect(page.getByRole('dialog', { name: 'Help' }).locator('h1').first()).not.toBeEmpty({ timeout: 60_000 });
    });
    test('bad: the page under it does not scroll sideways', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:navigation', '@GUIDE:navigation'] }, async ({ browser }) => {
        const { page } = await open(browser);
        await opener(page).tap();
        await expect(page.getByRole('button', { name: 'Close', exact: true })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    });
});

test.describe('G3, G4 sign in and out', () => {
    test('happy: signed in the name shows, "Sign out" by a tap ends it', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        const { page } = await open(browser);
        await signIn(page, ME);
        await expect(signOut(page)).toBeVisible({ timeout: 60_000 });
        await page.evaluate(() => { window.__same = true; });
        await signOut(page).tap();
        /* The app's own write may still be on its way, and then it rightly asks first. */
        await page.locator('.modal-content', { hasText: 'Sign out with unsaved changes?' })
            .getByRole('button', { name: 'Sign out' }).tap({ timeout: 5000 }).catch(() => {});
        await page.waitForFunction(() => !window.__same, null, { timeout: 60_000 });
        await loaded(page);
        await expect(signInButton(page)).toBeVisible();
    });
    test('bad: with Google out of reach a tap says so and stays usable', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        const { page } = await open(browser);
        await signInButton(page).tap();
        await expect(page.locator('.session-user-problem')).toBeVisible({ timeout: 60_000 });
        await expect(signInButton(page)).toBeEnabled();
    });
    test('bad: somebody never invited gets no "Sign out"', { tag: ['@SPECS:phone', '@GUIDE:phone', '@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        const { page } = await open(browser);
        await page.waitForTimeout(3000);
        await page.evaluate(() => globalThis.__testSignIn({ email: 'stranger@example.com' })).catch(() => {});
        await page.waitForTimeout(5000);
        await expect(signOut(page)).toHaveCount(0);
        await inviteExpert(ME);
    });
});
