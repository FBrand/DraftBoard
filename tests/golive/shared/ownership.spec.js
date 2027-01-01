/**
 * Who holds a board: claiming and releasing one's own, maintaining the shared one, and Reset Scouting.
 * Rows S19, S20 and S22 of tests/golive/INVENTORY.md.
 */
import { collection, doc, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';
import { more, openMore, moreItem } from '../../support/header';

const ME = 'second@example.com';
const OTHER = 'lead@example.com';
const ADMIN = 'boss@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const owner = async () => (await doc('boards/b_2026_dan')).o ?? null;
const role = async () => JSON.stringify(Object.values(await collection(`seasons/${await season()}/stages`)).concat(Object.values(await collection('stages'))));
const rows = page => page.locator('.scouting-rank-list .scouting-rank-row');

async function on(browser, board, email) {
    await put('settings/show', { s: await season() });
    const it = await open(browser, { view: 'scouting', email });
    await it.page.goto(`/?view=scouting&board=${board}`);
    await loaded(it.page, email);
    await expect(rows(it.page).first()).toBeVisible({ timeout: 45_000 });
    await it.page.waitForTimeout(3000);
    return it;
}
async function offered(page, name) {
    await openMore(page);
    const there = await moreItem(page, name).count();
    await page.keyboard.press('Escape');
    return there > 0;
}

test.describe('S19 claim and release', () => {
    test('happy: claimed, then released again', { tag: ['@SPECS:boards', '@GUIDE:boards'] }, async ({ browser }) => {
        const { page, uid } = await on(browser, 'b_2026_dan', ME);
        await more(page, 'Claim This Board');
        await expect.poll(owner, { timeout: 30_000 }).toBe(uid);
        await expect.poll(() => offered(page, 'Release Board Ownership'), { timeout: 30_000 }).toBe(true);
        await more(page, 'Release Board Ownership');
        await expect.poll(owner, { timeout: 30_000 }).toBeNull();
    });
    test('bad: a board somebody holds cannot be claimed', { tag: ['@SPECS:boards', '@GUIDE:boards'] }, async ({ browser }) => {
        const first = await on(browser, 'b_2026_dan', OTHER);
        await more(first.page, 'Claim This Board');
        await expect.poll(owner, { timeout: 30_000 }).toBe(first.uid);
        const { page } = await on(browser, 'b_2026_dan', ME);
        expect(await offered(page, 'Claim This Board')).toBe(false);
        expect(await offered(page, 'Release Board Ownership')).toBe(false);
    });
    test('bad: claimed by two at once, one holds it and the other is not told they do', { tag: ['@SPECS:boards', '@GUIDE:boards'] }, async ({ browser }) => {
        const a = await on(browser, 'b_2026_dan', ME);
        const b = await on(browser, 'b_2026_dan', OTHER);
        await Promise.all([more(a.page, 'Claim This Board'), more(b.page, 'Claim This Board')]);
        await a.page.waitForTimeout(8000);
        const holds = await owner();
        expect([a.uid, b.uid]).toContain(holds);
        const loser = holds === a.uid ? b : a;
        expect(await offered(loser.page, 'Release Board Ownership')).toBe(false);
    });
});

test.describe('S20 maintaining the shared board', () => {
    const SHARED = 'b_consensus_s_2026';
    const shown = page => page.locator('.board-switcher.maintained');
    test('happy: taken on and given up', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
        const { page } = await on(browser, SHARED, ME);
        await more(page, 'Maintain shared board');
        await expect(shown(page)).toContainText('You', { timeout: 30_000 });
        await more(page, 'Release shared board');
        await expect(shown(page)).toContainText('Unmaintained', { timeout: 30_000 });
    });
    test('bad: while one maintains it, another expert can neither take it nor put them off it', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
        const first = await on(browser, SHARED, OTHER);
        await more(first.page, 'Maintain shared board');
        await expect(shown(first.page)).toContainText('You', { timeout: 30_000 });
        const { page } = await on(browser, SHARED, ME);
        await expect(shown(page)).toContainText('MAINTAINED BY', { timeout: 30_000 });
        expect(await offered(page, 'Maintain shared board')).toBe(false);
        expect(await offered(page, 'Release their role')).toBe(false);
    });
    test('bad: taken on by two at once, only one is told they maintain it', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
        const a = await on(browser, SHARED, ME);
        const b = await on(browser, SHARED, OTHER);
        await Promise.all([more(a.page, 'Maintain shared board'), more(b.page, 'Maintain shared board')]);
        await a.page.waitForTimeout(8000);
        const told = [];
        for (const it of [a, b]) told.push((await shown(it.page).innerText()).includes('You'));
        expect(told.filter(Boolean).length).toBe(1);
    });
    test('bad: the administrator can release a role somebody left behind, and its holder is told', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
        const first = await on(browser, SHARED, OTHER);
        await more(first.page, 'Maintain shared board');
        await expect(shown(first.page)).toContainText('You', { timeout: 30_000 });
        await put(`admins/${ADMIN}`, { addedBy: 'test-harness' });
        const { page } = await on(browser, SHARED, ADMIN);
        await expect(shown(page)).toContainText('MAINTAINED BY', { timeout: 30_000 });
        await page.waitForTimeout(3000);
        await more(page, 'Release their role');
        const confirm = page.locator('.modal-content').getByRole('button', { name: /Release/ });
        if (await confirm.count()) await confirm.click();
        await expect(shown(page)).toContainText('Unmaintained', { timeout: 30_000 });
        await expect(shown(first.page)).toContainText('Unmaintained', { timeout: 30_000 });
    });
});

test.describe('S22 Reset Scouting', () => {
    test('bad: with no board of one\'s own it is not offered', { tag: ['@SPECS:ranking', '@GUIDE:ranking', '@SPECS:boards', '@GUIDE:boards', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
        const { page } = await on(browser, 'b_2026_dan', ME);
        expect(await offered(page, 'Reset Scouting')).toBe(false);
    });
    test('bad: Cancel keeps my board and everybody else\'s', { tag: ['@SPECS:ranking', '@GUIDE:ranking', '@SPECS:boards', '@GUIDE:boards', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
        const { page } = await on(browser, 'b_2026_dan', ME);
        await more(page, 'Copy this board');
        await page.getByLabel('Board Name').fill('Mine');
        await page.getByRole('button', { name: 'Create Board', exact: true }).click();
        await expect(page.locator('.new-board')).toHaveCount(0, { timeout: 30_000 });
        await page.waitForTimeout(3000);
        const was = JSON.stringify(await collection('boards'));
        await more(page, 'Reset Scouting');
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await page.waitForTimeout(4000);
        expect(JSON.stringify(await collection('boards'))).toBe(was);
    });
});

test('S22 happy: my board is emptied into one, nobody else\x27s is touched, and it stays so', { tag: ['@SPECS:ranking', '@GUIDE:ranking', '@SPECS:boards', '@GUIDE:boards'] }, async ({ browser }) => {
    const { page, uid } = await on(browser, 'b_2026_dan', ME);
    await more(page, 'Copy this board');
    await page.getByLabel('Board Name').fill('Mine');
    await page.getByRole('button', { name: 'Create Board', exact: true }).click();
    await expect(page.locator('.new-board')).toHaveCount(0, { timeout: 30_000 });
    await page.waitForTimeout(3000);
    const mine = async () => Object.entries(await collection('boards')).filter(([, b]) => b.o === uid && !b.x);
    const others = async () => JSON.stringify([await collection('boards/b_2026_dan/entries'), await collection('boards/b_2026_ryan/entries')]);
    const placed = async () => (await Promise.all((await mine()).map(async ([id]) => Object.values(await collection(`boards/${id}/entries`))
        .filter(e => !e.x && e.r != null).length))).reduce((a, b) => a + b, 0);
    expect(await placed()).toBeGreaterThan(0);
    const was = await others();
    await more(page, 'Reset Scouting');
    await page.locator('.modal-content').getByRole('button', { name: /^Reset/ }).click();
    await expect.poll(placed, { timeout: 30_000 }).toBe(0);
    expect((await mine()).length).toBe(1);
    expect(await others()).toBe(was);
});
