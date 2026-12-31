/**
 * The viewer: somebody who is not signed in, on the shared build (SPEC §6: "cannot change anything an
 * expert has published, and can build and keep their own version locally"). Most who open the page.
 * For each action: it works and is there after a reload, the database is unchanged and another visitor's
 * page too; and what an expert changes afterwards still reaches them.
 */
import { collection, collectionGroup, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';
import { more } from '../../support/header';
import { dragTo } from '../../fast/helpers';

const ME = 'second@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
/** Everything a viewer must not be able to change. */
const database = async () => {
    const all = {};
    for (const c of ['players', 'boards', 'seasons', 'settings']) all[c] = await collection(c);
    for (const g of ['rows', 'bands', 'entries']) all[g] = await collectionGroup(g);
    return JSON.stringify(all);
};
const body = page => page.locator('.roster-body');
const grid = page => page.locator('.roster-grid').first();
const filled = page => grid(page).locator('.rv-slot.filled');
const cuts = page => page.locator('.roster-cuts').first();
const onScreen = page => body(page).innerText();
const undo = page => page.getByRole('button', { name: 'Undo', exact: true });

async function visit(browser, view) {
    await put('settings/show', { s: await season() });
    const it = await open(browser, { view });
    await it.page.setViewportSize({ width: 2400, height: 2400 });
    return it;
}
async function again(page) {
    await page.reload();
    await loaded(page);
    await page.waitForTimeout(4000);
}

for (const [view, title, resetName, opener, act] of [
    ['roster', 'Roster', 'Reset Roster', '+ Sign Player', 'Sign FA'],
    ['fa', 'Free Agency', 'Reset Free Agency', '+ Add Candidate', 'Add as FA Target'],
]) {
    test.describe(`viewer, ${title}`, () => {
        async function chart(browser) {
            const it = await visit(browser, view);
            await expect(filled(it.page).first()).toBeVisible({ timeout: 45_000 });
            await it.page.waitForTimeout(3000);
            return { ...it, was: await onScreen(it.page), held: await database() };
        }
        const cutOne = async page => {
            const name = (await filled(page).first().locator('.rv-slot-name').innerText()).split('\n').at(-1).trim();
            await dragTo(page, filled(page).first(), cuts(page));
            await expect(cuts(page)).toContainText(name);
            return name;
        };
        /** What one did is one's own: there after a reload, nowhere else. */
        async function ownOnly(browser, it) {
            await it.page.waitForTimeout(3000);
            const now = await onScreen(it.page);
            expect(now).not.toBe(it.was);
            await again(it.page);
            expect(await onScreen(it.page)).toBe(now);
            expect(await database()).toBe(it.held);
            const other = await visit(browser, view);
            await expect(filled(other.page).first()).toBeVisible({ timeout: 45_000 });
            await other.page.waitForTimeout(3000);
            expect(await onScreen(other.page)).toBe(it.was);
        }

        test('F3 happy: a viewer drags a player to the Cut Panel; it is theirs alone', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:chart-drag', '@GUIDE:chart-drag'] }, async ({ browser }) => {
            const it = await chart(browser);
            await cutOne(it.page);
            await ownOnly(browser, it);
        });
        test('F4 happy: a viewer adds a spot to a row; it is theirs alone', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-rows', '@GUIDE:chart-rows'] }, async ({ browser }) => {
            const it = await chart(browser);
            const spots = () => grid(it.page).locator('.rv-slot').count();
            const before = await spots();
            await it.page.locator('.rv-pos-ctrl').first().getByRole('button', { name: '+' }).click();
            await expect.poll(spots).toBeGreaterThan(before);
            await it.page.waitForTimeout(3000);
            const now = await spots();
            await again(it.page);
            expect(await spots()).toBe(now);
            expect(await database()).toBe(it.held);
        });
        test('F2 happy: a viewer signs a player; it is theirs alone', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:chart-drag', '@GUIDE:chart-drag'] }, async ({ browser }) => {
            const it = await chart(browser);
            await it.page.locator('button', { hasText: opener }).first().click();
            const modal = it.page.locator('.modal-content');
            await modal.getByLabel('Player Name').fill('Gary Gunner');
            await modal.getByLabel('Position', { exact: true }).fill('WR');
            await modal.getByRole('button', { name: act, exact: true }).click();
            await expect(body(it.page)).toContainText('Gunner');
            await ownOnly(browser, it);
        });
        test('F5 happy: a viewer\'s Undo takes their drag back, kept after a reload', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-rows', '@GUIDE:chart-rows', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
            const it = await chart(browser);
            await cutOne(it.page);
            await undo(it.page).click();
            await expect.poll(() => onScreen(it.page)).toBe(it.was);
            await again(it.page);
            expect(await onScreen(it.page)).toBe(it.was);
            expect(await database()).toBe(it.held);
        });
        test('F5 bad: with nothing done there is nothing to undo, also after a reload', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-rows', '@GUIDE:chart-rows', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
            const it = await chart(browser);
            await expect(undo(it.page)).toBeDisabled();
            await cutOne(it.page);
            await again(it.page);
            await expect(undo(it.page)).toBeDisabled();
        });
        test('F11 bad: cancelling the reset keeps the viewer\'s own changes', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-versions', '@GUIDE:chart-versions', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
            const it = await chart(browser);
            await cutOne(it.page);
            await it.page.waitForTimeout(3000);
            const now = await onScreen(it.page);
            await more(it.page, resetName);
            await it.page.locator('.modal-content').getByRole('button', { name: 'Cancel' }).click();
            await it.page.waitForTimeout(3000);
            expect(await onScreen(it.page)).toBe(now);
        });
        /* What an expert changes afterwards reaches them: their own copy does not hide it. */
        test('F3 bad: after their own change, a player an expert renames is renamed for the viewer too', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:boards', '@GUIDE:boards', '@SPECS:chart-drag', '@GUIDE:chart-drag'] }, async ({ browser }) => {
            const it = await chart(browser);
            await cutOne(it.page);
            await it.page.waitForTimeout(3000);
            const name = (await filled(it.page).nth(1).locator('.rv-slot-name').innerText()).split('\n').at(-1).trim();
            const found = Object.entries(await collection('players')).filter(([, p]) => p.n.endsWith(name));
            expect(found).toHaveLength(1);
            const [id, p] = found[0];
            await put(`players/${id}`, { ...p, n: 'Renamed Byexpert' });
            await again(it.page);
            await expect(grid(it.page)).toContainText('Byexpert', { timeout: 30_000 });
        });
        test('F9 bad: what an expert publishes afterwards is there under "Official", and the viewer\'s own stays', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
            const it = await chart(browser);
            const mine = await cutOne(it.page);
            await it.page.waitForTimeout(3000);
            const own = await onScreen(it.page);
            const expert = await open(browser, { view, email: ME });
            await expert.page.setViewportSize({ width: 2400, height: 2400 });
            await expect(filled(expert.page).first()).toBeVisible({ timeout: 45_000 });
            await expert.page.waitForTimeout(3000);
            const theirs = (await filled(expert.page).nth(1).locator('.rv-slot-name').innerText()).split('\n').at(-1).trim();
            await dragTo(expert.page, filled(expert.page).nth(1), cuts(expert.page));
            await expect(cuts(expert.page)).toContainText(theirs);
            await expert.page.getByRole('button', { name: 'Maintain it' }).click();
            await expect(expert.page.getByText(/You maintain the official/)).toBeVisible({ timeout: 30_000 });
            await expert.page.locator('.official-bar').getByRole('button', { name: 'Make official' }).click();
            await expert.page.locator('.modal-content').getByRole('button', { name: 'Make official' }).click();
            await expert.page.waitForTimeout(6000);
            await again(it.page);
            expect(await onScreen(it.page)).toBe(own);
            await it.page.getByRole('button', { name: 'Official', exact: true }).click();
            await expect(cuts(it.page)).toContainText(theirs, { timeout: 30_000 });
            await expect(cuts(it.page)).not.toContainText(mine);
        });
    });
}

const rows = page => page.locator('.scouting-rank-list .scouting-rank-row');
const names = async (page, n = 6) => (await rows(page).locator('.player-name').allInnerTexts()).slice(0, n).map(t => t.trim());
const card = page => page.locator('.right-panel:visible').last();
const tags = page => card(page).locator('.scouting-tag-btn');
const active = page => card(page).locator('.scouting-tag-btn.active');
const open1 = async (page, name) => {
    await page.waitForTimeout(1500);
    if (!await card(page).filter({ hasText: name.split(' ').at(-1) }).count()) {
        await rows(page).filter({ hasText: name }).first().locator('.scouting-rank-card').click();
    }
    await expect(card(page)).toContainText(name.split(' ').at(-1));
};
const idOf = async name => Object.entries(await collection('players')).find(([, p]) => p.n === name)[0];
const rename = async (name, to) => {
    const id = await idOf(name);
    await put(`players/${id}`, { ...(await collection('players'))[id], n: to });
};

test.describe('viewer, Scouting', () => {
    async function published(browser) {
        const it = await visit(browser, 'scouting');
        await expect(rows(it.page).first()).toBeVisible({ timeout: 45_000 });
        await it.page.waitForTimeout(3000);
        return it;
    }
    /** A copy of the consensus, which is what a viewer can change. */
    async function mine(browser) {
        const it = await published(browser);
        const held = await database();
        await more(it.page, 'Copy this board');
        await it.page.getByLabel('Board Name').fill('Mine');
        await it.page.getByRole('button', { name: 'Create Board', exact: true }).click();
        await expect(it.page.locator('.new-board')).toHaveCount(0, { timeout: 30_000 });
        await expect(rows(it.page).first()).toBeVisible({ timeout: 45_000 });
        await it.page.waitForTimeout(3000);
        return { ...it, held };
    }

    test('S4 bad: on the published board a viewer\'s drag changes nothing', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const it = await published(browser);
        const before = await names(it.page);
        const held = await database();
        await dragTo(it.page, rows(it.page).nth(2), rows(it.page).nth(0));
        await it.page.waitForTimeout(3000);
        expect(await names(it.page)).toEqual(before);
        expect(await database()).toBe(held);
    });
    test('S6 bad: on the published board a viewer is offered no tag', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const it = await published(browser);
        const held = await database();
        const [first] = await names(it.page, 1);
        await open1(it.page, first);
        await expect(tags(it.page)).toHaveCount(0);
        expect(await database()).toBe(held);
    });
    test('S7 happy: a viewer\'s note on the published board is theirs alone and kept', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const it = await published(browser);
        const held = await database();
        const [first] = await names(it.page, 1);
        await open1(it.page, first);
        const field = card(it.page).getByPlaceholder(/^Add notes/);
        await field.fill('Seen by a viewer');
        await field.press('Enter');
        await expect(card(it.page)).toContainText('Seen by a viewer');
        await again(it.page);
        await open1(it.page, first);
        await expect(card(it.page)).toContainText('Seen by a viewer');
        expect(await database()).toBe(held);
        expect(JSON.stringify(await collectionGroup('remarks'))).not.toContain('Seen by a viewer');
    });
    test('S16 happy: a viewer\'s copy is theirs alone and there after a reload', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:ranking', '@GUIDE:ranking', '@SPECS:boards', '@GUIDE:boards'] }, async ({ browser }) => {
        const it = await mine(browser);
        const before = await names(it.page);
        await again(it.page);
        await expect(it.page.getByRole('group', { name: 'Board', exact: true })).toContainText('Mine');
        await expect.poll(() => names(it.page)).toEqual(before);
        expect(await database()).toBe(it.held);
        const other = await published(browser);
        await expect(other.page.getByRole('group', { name: 'Board', exact: true })).not.toContainText('Mine');
    });
    test('S4 happy: a viewer ranks their copy; it is theirs alone', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:viewer', '@GUIDE:viewer', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const it = await mine(browser);
        const before = await names(it.page);
        await dragTo(it.page, rows(it.page).nth(2), rows(it.page).nth(0));
        const want = [before[2], before[0], before[1], ...before.slice(3)];
        await expect.poll(() => names(it.page)).toEqual(want);
        await again(it.page);
        await expect(it.page.getByRole('group', { name: 'Board', exact: true })).toContainText('Mine');
        await expect.poll(() => names(it.page)).toEqual(want);
        expect(await database()).toBe(it.held);
        const other = await published(browser);
        expect(await names(other.page)).toEqual(before);
    });
    test('S6 happy: a viewer\'s tag on their copy is kept', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:viewer', '@GUIDE:viewer', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const it = await mine(browser);
        const [first] = await names(it.page, 1);
        await open1(it.page, first);
        const label = await tags(it.page).nth(1).innerText();
        await tags(it.page).nth(1).click();
        await again(it.page);
        await expect(it.page.getByRole('group', { name: 'Board', exact: true })).toContainText('Mine');
        await open1(it.page, first);
        await expect(active(it.page)).toHaveText(label);
        expect(await database()).toBe(it.held);
    });
    test('S7 happy: a viewer\'s remark on their copy is kept and stays in their browser', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:viewer', '@GUIDE:viewer', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const it = await mine(browser);
        const [first] = await names(it.page, 1);
        await open1(it.page, first);
        const field = card(it.page).getByPlaceholder(/^Add /).first();
        await field.fill('Seen by a viewer');
        await field.press('Enter');
        await expect(card(it.page)).toContainText('Seen by a viewer');
        await again(it.page);
        await expect(it.page.getByRole('group', { name: 'Board', exact: true })).toContainText('Mine');
        await open1(it.page, first);
        await expect(card(it.page)).toContainText('Seen by a viewer');
        expect(await database()).toBe(it.held);
        expect(JSON.stringify(await collectionGroup('remarks'))).not.toContain('Seen by a viewer');
    });
    /* SPEC §6 and the inventory's S8 to S11: a viewer's correction stays local and hides no later shared data. */
    test('S8 happy: a viewer\'s correction of a name is theirs alone', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:viewer', '@GUIDE:viewer', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const it = await mine(browser);
        const [first] = await names(it.page, 1);
        await open1(it.page, first);
        await card(it.page).getByRole('button', { name: 'Edit name, position and school' }).click();
        await card(it.page).getByLabel('Name', { exact: true }).fill('Myown Spelling');
        await card(it.page).getByRole('button', { name: 'Save', exact: true }).click();
        await expect(rows(it.page).first()).toContainText('Spelling');
        await again(it.page);
        await expect(it.page.getByRole('group', { name: 'Board', exact: true })).toContainText('Mine');
        await expect(rows(it.page).first()).toContainText('Spelling');
        expect(await database()).toBe(it.held);
    });
    test('S8 bad: after a viewer\'s own correction, an expert\'s later rename of another player reaches them', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking', '@SPECS:boards', '@GUIDE:boards'] }, async ({ browser }) => {
        const it = await mine(browser);
        const [first, second] = await names(it.page, 2);
        await open1(it.page, first);
        await card(it.page).getByRole('button', { name: 'Edit name, position and school' }).click();
        await card(it.page).getByLabel('Name', { exact: true }).fill('Myown Spelling');
        await card(it.page).getByRole('button', { name: 'Save', exact: true }).click();
        await expect(rows(it.page).first()).toContainText('Spelling');
        await rename(second, 'Renamed Byexpert');
        await again(it.page);
        await expect(it.page.getByRole('group', { name: 'Board', exact: true })).toContainText('Mine');
        await expect(rows(it.page).nth(1)).toContainText('Byexpert', { timeout: 30_000 });
        await expect(rows(it.page).first()).toContainText('Spelling');
    });
    test('S14 happy: a viewer\'s Undo takes their ranking back', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:viewer', '@GUIDE:viewer', '@SPECS:ranking', '@GUIDE:ranking', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
        const it = await mine(browser);
        const before = await names(it.page);
        await dragTo(it.page, rows(it.page).nth(2), rows(it.page).nth(0));
        await expect.poll(() => names(it.page)).not.toEqual(before);
        await undo(it.page).click();
        await expect.poll(() => names(it.page)).toEqual(before);
        expect(await database()).toBe(it.held);
    });
});

const settingsWindow = page => page.locator('.app-settings');
const field = (page, title) => settingsWindow(page).locator('.settings-field', { has: page.locator(`.settings-label:text-is("${title}")`) })
    .locator('input, textarea').first();
const openSettings = async (page) => {
    await more(page, 'Settings');
    await expect(settingsWindow(page)).toBeVisible();
};
const saveSettings = async (page) => {
    await settingsWindow(page).getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForTimeout(3000);
};
const value = async (page, title) => {
    await again(page);
    await openSettings(page);
    return (await field(page, title).inputValue()).replace(/\s/g, '').toUpperCase();
};

test.describe('viewer, Settings', () => {
    async function changed(browser) {
        const it = await visit(browser, 'scouting');
        await it.page.waitForTimeout(3000);
        const held = await database();
        await openSettings(it.page);
        await field(it.page, 'Team').fill('DEN');
        await saveSettings(it.page);
        return { ...it, held };
    }
    async function expertSaves(browser, title, text) {
        const it = await open(browser, { view: 'scouting', email: ME });
        await it.page.waitForTimeout(3000);
        await openSettings(it.page);
        await field(it.page, title).fill(text);
        await saveSettings(it.page);
    }
    test('S23a happy: a viewer\'s team is kept and is theirs alone', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:settings', '@GUIDE:settings'] }, async ({ browser }) => {
        const it = await changed(browser);
        expect(await value(it.page, 'Team')).toBe('DEN');
        expect(await database()).toBe(it.held);
    });
    test('S23a happy: a viewer who has changed nothing sees what an expert saves later', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:settings', '@GUIDE:settings'] }, async ({ browser }) => {
        const it = await visit(browser, 'scouting');
        await expertSaves(browser, 'Positional value', 'WR, QB, EDGE');
        expect(await value(it.page, 'Positional value')).toContain('WR,QB,EDGE');
    });
    test('S23a bad: an expert changing another setting later still reaches the viewer', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:settings', '@GUIDE:settings'] }, async ({ browser }) => {
        const it = await changed(browser);
        await expertSaves(browser, 'Positional value', 'WR, QB, EDGE');
        expect(await value(it.page, 'Positional value')).toContain('WR,QB,EDGE');
        await settingsWindow(it.page).getByRole('button', { name: 'Cancel' }).click();
        expect(await value(it.page, 'Team')).toBe('DEN');
    });
    test('S23a bad: an expert changing the same setting later does not undo the viewer\'s', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:undo', '@GUIDE:undo', '@SPECS:settings', '@GUIDE:settings'] }, async ({ browser }) => {
        const it = await changed(browser);
        await expertSaves(browser, 'Team', 'KC');
        expect(await value(it.page, 'Team')).toBe('DEN');
    });
});
