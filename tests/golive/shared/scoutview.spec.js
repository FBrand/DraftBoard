/** Scouting: the filter, the grouping and its headings, and who can see one's own board. */
import { collection, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';
import { ownBoard, boardOption } from '../../support/header';

const ME = 'second@example.com';
const OTHER = 'other@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const rows = page => page.locator('.scouting-rank-list .scouting-rank-row');
const filter = page => page.getByLabel('Filter', { exact: true });
const group = page => page.getByLabel('Group by', { exact: true });
const see = page => page.getByLabel('Who can see this board');
const heads = page => page.locator('.sg-group-header');
const inGroups = page => page.locator('.sg-row');
const T = (...g) => g.flatMap(x => [`@SPECS:${x}`, `@GUIDE:${x}`]);
const boards = async () => JSON.stringify(await collection('boards'));

async function scouting(browser, { own = false } = {}) {
    await put('settings/show', { s: await season() });
    const it = await open(browser, { view: 'scouting', email: ME });
    await it.page.setViewportSize({ width: 1800, height: 1200 });
    if (own) await ownBoard(it.page);
    await expect(rows(it.page).first()).toBeVisible({ timeout: 45_000 });
    await expect(rows(it.page).first().locator('.scouting-rank-num')).not.toHaveText('???', { timeout: 30_000 });
    await it.page.waitForTimeout(3000);
    return it.page;
}

test.describe('S24 filter', () => {
    const tagFirst = async page => {
        await rows(page).first().locator('.scouting-rank-card').click();
        await page.locator('.right-panel').getByRole('button', { name: /^(★ )?Like|^★$/ }).first().click();
        await page.waitForTimeout(2000);
    };
    test('happy: "Like" leaves only the liked, "None" brings all back', { tag: T('ranking') }, async ({ browser }) => {
        const page = await scouting(browser, { own: true });
        const all = await inGroups(page).count();
        await tagFirst(page);
        await filter(page).selectOption('like');
        await expect.poll(() => inGroups(page).count()).toBeLessThan(all);
        expect(await inGroups(page).count()).toBeGreaterThan(0);
        await filter(page).selectOption('all');
        await expect.poll(() => inGroups(page).count()).toBe(all);
    });
    test('bad: a tag nobody carries leaves an empty list and no error', { tag: T('ranking') }, async ({ browser }) => {
        const page = await scouting(browser, { own: true });
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await filter(page).selectOption('injury');
        await expect(inGroups(page)).toHaveCount(0);
        expect(errors).toEqual([]);
    });
    test('bad: filtering writes nothing', { tag: T('ranking', 'saving') }, async ({ browser }) => {
        const page = await scouting(browser, { own: true });
        const before = await boards();
        await filter(page).selectOption('untagged');
        await page.waitForTimeout(2000);
        expect(await boards()).toBe(before);
    });
});

test.describe('S25 group by', () => {
    const labels = async page => (await page.locator('.sg-group-label').allTextContents()).join('|');
    test('happy: by school and by round make other groups of the same players', { tag: T('ranking') }, async ({ browser }) => {
        const page = await scouting(browser);
        const all = await inGroups(page).count();
        const byPosition = await labels(page);
        for (const how of ['school', 'round']) {
            await group(page).selectOption(how);
            await expect.poll(() => labels(page)).not.toBe(byPosition);
            await expect.poll(() => inGroups(page).count()).toBeGreaterThan(0);
        }
        await group(page).selectOption('position');
        await expect.poll(() => labels(page)).toBe(byPosition);
        await expect(inGroups(page)).toHaveCount(all);
    });
    test('bad: grouping writes nothing', { tag: T('ranking', 'saving') }, async ({ browser }) => {
        const page = await scouting(browser);
        const before = await boards();
        await group(page).selectOption('school');
        await page.waitForTimeout(2000);
        expect(await boards()).toBe(before);
    });
    test('bad: a closed group of one grouping closes nothing in another', { tag: T('ranking') }, async ({ browser }) => {
        const page = await scouting(browser);
        await heads(page).first().click();
        await group(page).selectOption('school');
        await expect(page.locator('.sg-group-header[aria-expanded="false"]')).toHaveCount(0);
    });
});

test.describe('S26 group heading', () => {
    test('happy: a click closes the group, the next opens it', { tag: T('ranking') }, async ({ browser }) => {
        const page = await scouting(browser);
        const all = await inGroups(page).count();
        await heads(page).first().click();
        await expect(heads(page).first()).toHaveAttribute('aria-expanded', 'false');
        await expect.poll(() => inGroups(page).count()).toBeLessThan(all);
        await heads(page).first().click();
        await expect(inGroups(page)).toHaveCount(all);
    });
    test('bad: closing one leaves the others open', { tag: T('ranking') }, async ({ browser }) => {
        const page = await scouting(browser);
        await heads(page).first().click();
        await expect(page.locator('.sg-group-header[aria-expanded="false"]')).toHaveCount(1);
    });
    test('bad: closing writes nothing and hides nobody from the ranking', { tag: T('ranking', 'saving') }, async ({ browser }) => {
        const page = await scouting(browser);
        const before = await boards();
        const ranked = await rows(page).count();
        await heads(page).first().click();
        await page.waitForTimeout(2000);
        expect(await boards()).toBe(before);
        await expect(rows(page)).toHaveCount(ranked);
    });
});

test.describe('S27 who can see my board', () => {
    const theirs = async browser => {
        const it = await open(browser, { view: 'scouting', email: OTHER });
        await expect(rows(it.page).first()).toBeVisible({ timeout: 45_000 });
        await it.page.waitForTimeout(3000);
        return it.page;
    };
    const offered = async (page) => {
        const direct = boardOption(page, 'Mine');
        if (await direct.count()) return true;
        const menu = page.getByRole('group', { name: 'Board', exact: true }).getByRole('button', { name: /▾$/ });
        if (!await menu.count()) return false;
        await menu.click();
        return await page.getByRole('menuitem', { name: 'Mine', exact: true }).count() > 0;
    };
    test('happy: another choice is stored and still chosen after a reload', { tag: T('boards') }, async ({ browser }) => {
        const page = await scouting(browser, { own: true });
        /* A copy can start out as anything: choose something it is not. */
        const other = await see(page).inputValue() === 'public' ? 'expert' : 'public';
        await see(page).selectOption(other);
        await expect(see(page)).toHaveValue(other);
        await page.waitForTimeout(3000);
        await page.reload();
        await loaded(page, ME);
        await expect(see(page)).toHaveValue(other, { timeout: 45_000 });
    });
    test('bad: "Just you" is not offered to another expert', { tag: T('boards') }, async ({ browser }) => {
        const page = await scouting(browser, { own: true });
        await see(page).selectOption('private');
        await page.waitForTimeout(3000);
        expect(await offered(await theirs(browser))).toBe(false);
    });
    test('bad: on the consensus board there is nothing to choose', { tag: T('boards') }, async ({ browser }) => {
        const page = await scouting(browser);
        await expect(see(page)).toHaveCount(0);
    });
});
