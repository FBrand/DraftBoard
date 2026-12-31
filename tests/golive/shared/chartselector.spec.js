/** Whose chart is on screen and who may see one's own: row F1 of tests/golive/INVENTORY.md (SPEC §6). */
import { collection, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';
import { switcher } from '../../support/header';

const FIRST = 'first@example.com';
const SECOND = 'second@example.com';
const DB = /127\.0\.0\.1:808\d/;
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];

for (const [view, stage, noun] of [['roster', 'rosterState', /^Whose roster/i], ['fa', 'fa_state_v1', /^Whose /i]]) {
    test.describe(`F1 ${view}`, () => {
        const whose = page => switcher(page, noun).first();
        const choices = page => whose(page).locator('.switcher-btn');
        const theirs = page => choices(page).nth(2);
        const who = page => page.getByRole('combobox', { name: /^Who can see your/ });
        const grid = page => page.locator('.roster-grid .rv-slot.filled');
        const access = async uid => (await collection(`seasons/${await season()}/chart_access`))[`${stage}_${uid}`]?.v;

        async function owner(browser) {
            await put('settings/show', { s: await season() });
            const it = await open(browser, { view, email: FIRST });
            await expect(it.page.locator('.rv-pos-ctrl').first()).toBeVisible({ timeout: 45_000 });
            await it.page.waitForTimeout(3000);
            /* The first change makes the chart this expert's own, and lists it. */
            await it.page.locator('.rv-pos-ctrl button', { hasText: '+' }).first().click();
            await expect.poll(() => access(it.uid), { timeout: 30_000 }).toBe('expert');
            return it;
        }
        const choose = async (it, value) => {
            await who(it.page).selectOption(value);
            await expect.poll(() => access(it.uid), { timeout: 30_000 }).toBe(value);
        };

        test('F1 happy: another expert looks at it, read-only, and goes back to theirs', { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
            await owner(browser);
            const other = await open(browser, { view, email: SECOND });
            await expect(choices(other.page)).toHaveCount(3, { timeout: 30_000 });
            await theirs(other.page).click();
            await expect(other.page.locator('.official-bar')).toContainText('cannot be changed here', { timeout: 30_000 });
            await expect(grid(other.page).first()).toBeVisible();
            await expect(other.page.locator('.rv-pos-ctrl')).toHaveCount(0);
            await choices(other.page).nth(0).click();
            await expect(other.page.locator('.rv-pos-ctrl').first()).toBeVisible({ timeout: 30_000 });
        });
        test('F1 happy: "Everyone" shows it to a visitor, and the choice is kept after a reload', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
            const it = await owner(browser);
            const visitor = await open(browser, { view });
            await expect(choices(visitor.page)).toHaveCount(2, { timeout: 30_000 });
            await choose(it, 'public');
            await expect(choices(visitor.page)).toHaveCount(3, { timeout: 30_000 });
            await theirs(visitor.page).click();
            await expect(grid(visitor.page).first()).toBeVisible({ timeout: 30_000 });
            await it.page.reload();
            await loaded(it.page, FIRST);
            await expect(who(it.page)).toHaveValue('public', { timeout: 30_000 });
        });
        test('F1 bad: "Just you" is offered to nobody else, expert or visitor', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
            const it = await owner(browser);
            await choose(it, 'private');
            const other = await open(browser, { view, email: SECOND });
            const visitor = await open(browser, { view });
            await other.page.waitForTimeout(6000);
            await expect(choices(other.page)).toHaveCount(2);
            await expect(choices(visitor.page)).toHaveCount(2);
        });
        test('F1 bad: made private while somebody is looking, they are back on their own without an error', { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
            const it = await owner(browser);
            const other = await open(browser, { view, email: SECOND });
            await expect(choices(other.page)).toHaveCount(3, { timeout: 30_000 });
            await theirs(other.page).click();
            await expect(grid(other.page).first()).toBeVisible({ timeout: 30_000 });
            await choose(it, 'private');
            await expect(whose(other.page).locator('.switcher-btn.active')).toHaveText('Yours', { timeout: 30_000 });
            await expect(choices(other.page)).toHaveCount(2);
            await expect(other.page.locator('.app-toast')).toHaveCount(0);
        });
        test('F1 bad: without a connection another\'s chart is not shown as empty', { tag: ['@SPECS:saving', '@GUIDE:saving', '@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
            await owner(browser);
            const other = await open(browser, { view, email: SECOND });
            await expect(choices(other.page)).toHaveCount(3, { timeout: 30_000 });
            await other.page.route(DB, route => route.abort());
            await other.page.context().setOffline(true);
            await theirs(other.page).click();
            await other.page.waitForTimeout(20_000);
            await expect(other.page.locator('.official-bar')).not.toContainText('Nothing here yet');
            await expect(other.page.locator('.official-bar')).toContainText(/Loading|Could not read|cannot be changed/);
        });
    });
}
