/** Scouting on a board of one's own: rows S4 to S8, S11 and S14 of tests/golive/INVENTORY.md. */
import { collection, collectionGroup, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';
import { more } from '../../support/header';
import { dragTo } from '../../fast/helpers';

const ME = 'second@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const rows = page => page.locator('.scouting-rank-list .scouting-rank-row');
const names = async (page, n = 8) => (await rows(page).locator('.player-name').allInnerTexts()).slice(0, n).map(t => t.trim());
const card = page => page.locator('.right-panel');
const active = page => card(page).locator('.scouting-tag-btn.active');
const roundBox = page => card(page).getByLabel('Round', { exact: true });
const strength = page => card(page).getByPlaceholder(/^Add /).first();

/** A board of one's own, copied from the consensus, with its first player's card open. */
async function own(browser) {
    await put('settings/show', { s: await season() });
    const it = await open(browser, { view: 'scouting', email: ME });
    await it.page.setViewportSize({ width: 1800, height: 1400 });
    await more(it.page, 'New Board');
    await it.page.getByLabel('Board Name').fill('Mine');
    await it.page.getByLabel('Start From').selectOption('b_consensus_s_2026');
    await it.page.getByRole('button', { name: 'Create Board', exact: true }).click();
    await expect(it.page.locator('.new-board')).toHaveCount(0, { timeout: 30_000 });
    await expect(rows(it.page).first()).toBeVisible({ timeout: 45_000 });
    await it.page.waitForTimeout(3000);
    const id = Object.entries(await collection('boards')).find(([, b]) => b.l === 'Mine')[0];
    const entries = () => collection(`boards/${id}/entries`);
    const others = async () => JSON.stringify(await collection('boards/b_consensus_s_2026/entries'));
    const who = (await names(it.page, 1))[0];
    const [pid] = Object.entries(await collection('players')).find(([, p]) => p.n === who);
    const mine = async () => JSON.stringify((await entries())[pid] ?? null);
    const remarks = async () => JSON.stringify((await collectionGroup('remarks')).filter(r => r.id === it.uid && r.path.includes(pid)).map(r => r.fields));
    await rows(it.page).first().locator('.scouting-rank-card').click();
    await expect(card(it.page)).toContainText(who.split(' ').at(-1));
    return { ...it, id, pid, who, entries, mine, remarks, others };
}
async function again(it) {
    await it.page.reload();
    await loaded(it.page, ME);
    await expect(rows(it.page).first()).toBeVisible({ timeout: 45_000 });
    /* Until the board is read every rank is "???" (finding 31): what is shown then is not what was stored. */
    await expect(rows(it.page).first().locator('.scouting-rank-num')).not.toHaveText('???', { timeout: 30_000 });
}
/* The address keeps the card that was open: a second click would close it. */
const show = async (it, name) => {
    await it.page.waitForTimeout(1500);
    if (!await card(it.page).filter({ hasText: name.split(' ').at(-1) }).count()) {
        await rows(it.page).filter({ hasText: name }).first().locator('.scouting-rank-card').click();
    }
};

test.describe('S4 drag in the ranking', () => {
    test('happy: the third goes first, nobody lost, ranks once each, kept after a reload', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const it = await own(browser);
        const before = await names(it.page);
        const size = Object.keys(await it.entries()).length;
        const others = await it.others();
        await dragTo(it.page, rows(it.page).nth(2), rows(it.page).nth(0));
        const want = [before[2], before[0], before[1], ...before.slice(3)];
        await expect.poll(() => names(it.page)).toEqual(want);
        await it.page.waitForTimeout(4000);
        await again(it);
        expect(await names(it.page)).toEqual(want);
        expect(Object.keys(await it.entries()).length).toBe(size);
        expect(await it.others()).toBe(others);
    });
    test('bad: dropped outside the list, nobody moves', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const it = await own(browser);
        const before = await names(it.page);
        const was = JSON.stringify(await it.entries());
        await dragTo(it.page, rows(it.page).nth(2), it.page.locator('.view-tabbar'));
        await it.page.waitForTimeout(3000);
        expect(await names(it.page)).toEqual(before);
        expect(JSON.stringify(await it.entries())).toBe(was);
    });
    test('bad: on a board that is not mine, a drag changes nothing', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const it = await own(browser);
        await it.page.goto('/?view=scouting&board=b_2026_dan');
        await loaded(it.page, ME);
        await expect(rows(it.page).first()).toBeVisible({ timeout: 45_000 });
        await it.page.waitForTimeout(4000);
        const before = await names(it.page);
        const was = JSON.stringify(await collection('boards/b_2026_dan/entries'));
        await dragTo(it.page, rows(it.page).nth(2), rows(it.page).nth(0));
        await it.page.waitForTimeout(3000);
        expect(await names(it.page)).toEqual(before);
        expect(JSON.stringify(await collection('boards/b_2026_dan/entries'))).toBe(was);
    });
});

test.describe('S6 tags', () => {
    const tags = page => card(page).locator('.scouting-tag-btn');
    test('happy: set, kept after a reload, and taken off again', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const it = await own(browser);
        await tags(it.page).nth(1).click();
        const label = await tags(it.page).nth(1).innerText();
        await expect(active(it.page)).toHaveText(label);
        await it.page.waitForTimeout(3000);
        await again(it);
        await show(it, it.who);
        await expect(active(it.page)).toHaveText(label);
        await tags(it.page).nth(1).click();
        await expect(active(it.page)).toHaveCount(0);
    });
    test('bad: a second tag replaces the first, never both', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const it = await own(browser);
        await tags(it.page).nth(0).click();
        await tags(it.page).nth(1).click();
        await expect(active(it.page)).toHaveCount(1);
    });
    test('bad: a reload straight after the click keeps it', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const it = await own(browser);
        const label = await tags(it.page).nth(2).innerText();
        await tags(it.page).nth(2).click();
        await again(it);
        await show(it, it.who);
        await expect(active(it.page)).toHaveText(label);
    });
});

test.describe('S5 round and tier', () => {
    const type = async (page, text) => { await roundBox(page).fill(text); await roundBox(page).blur(); await page.waitForTimeout(3000); };
    test('happy: a new round moves him and is kept', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const it = await own(browser);
        const was = await it.mine();
        await type(it.page, '3');
        await expect.poll(it.mine).not.toBe(was);
        await again(it);
        await show(it, it.who);
        /* Closed and opened again: the card restored by the reload is the next test's business. */
        await card(it.page).locator('.close-btn').click();
        await rows(it.page).filter({ hasText: it.who }).first().locator('.scouting-rank-card').click();
        await expect(roundBox(it.page)).toHaveValue('3');
    });
    test('bad: after a reload the open card shows the stored round, and leaving its boxes changes nothing', { tag: ['@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const it = await own(browser);
        const stored = await it.mine();
        await again(it);
        await expect(card(it.page)).toContainText(it.who.split(' ').at(-1));
        await it.page.waitForTimeout(5000);
        const shown = await roundBox(it.page).inputValue();
        /* Tab through, typing nothing. */
        await roundBox(it.page).focus();
        await it.page.keyboard.press('Tab');
        await it.page.keyboard.press('Tab');
        await it.page.waitForTimeout(4000);
        expect.soft(shown).toBe(String(JSON.parse(stored).r));
        expect(await it.mine()).toBe(stored);
    });
    for (const [what, value] of [['zero', '0'], ['a negative number', '-2']]) {
        test(`bad: ${what} is not stored as a round`, { tag: ['@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
            const it = await own(browser);
            await type(it.page, value);
            await again(it);
            await show(it, it.who);
            await expect(roundBox(it.page)).not.toHaveValue(value);
            expect(JSON.parse(await it.mine()).r ?? null).not.toBe(Number(value));
        });
    }
});

test.describe('S7 remarks', () => {
    const add = async (page, text) => { await strength(page).fill(text); await strength(page).press('Enter'); };
    test('happy: added under my name, kept after a reload, and removed', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const it = await own(browser);
        await add(it.page, 'Quick first step');
        await expect.poll(it.remarks, { timeout: 30_000 }).toContain('Quick first step');
        await again(it);
        await show(it, it.who);
        await expect(card(it.page)).toContainText('Quick first step');
        await card(it.page).locator('li', { hasText: 'Quick first step' }).getByRole('button', { name: /^Remove / }).click();
        await expect.poll(it.remarks, { timeout: 30_000 }).not.toContain('Quick first step');
    });
    test('bad: blank is not added', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const it = await own(browser);
        const was = await it.remarks();
        await add(it.page, '    ');
        await it.page.waitForTimeout(3000);
        expect(await it.remarks()).toBe(was);
    });
    test('bad: markup is shown as written', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const it = await own(browser);
        const text = '<b>bold</b> "quoted" =1+1';
        await add(it.page, text);
        await expect(card(it.page)).toContainText(text);
        await again(it);
        await show(it, it.who);
        await expect(card(it.page)).toContainText(text);
    });
});

test.describe('S8 edit name', () => {
    const edit = async (page, name) => {
        await card(page).getByRole('button', { name: 'Edit name, position and school' }).click();
        await card(page).getByLabel('Name', { exact: true }).fill(name);
    };
    const stored = async it => (await collection('players'))[it.pid].n;
    test('happy: renamed, in the list too, and kept after a reload', { tag: ['@SPECS:player-card', '@GUIDE:player-card', '@SPECS:boards', '@GUIDE:boards'] }, async ({ browser }) => {
        const it = await own(browser);
        await edit(it.page, 'Golive Renamed');
        await card(it.page).getByRole('button', { name: 'Save', exact: true }).click();
        await expect.poll(() => stored(it), { timeout: 30_000 }).toBe('Golive Renamed');
        await again(it);
        await expect(rows(it.page).filter({ hasText: 'Golive Renamed' })).toHaveCount(1);
        await expect(rows(it.page).filter({ hasText: it.who })).toHaveCount(0);
    });
    test('bad: a blank name is not stored', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:player-card', '@GUIDE:player-card'] }, async ({ browser }) => {
        const it = await own(browser);
        await edit(it.page, '   ');
        await card(it.page).getByRole('button', { name: 'Save', exact: true }).click();
        await it.page.waitForTimeout(3000);
        expect(await stored(it)).toBe(it.who);
    });
    test('bad: Cancel keeps the old name', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:player-card', '@GUIDE:player-card'] }, async ({ browser }) => {
        const it = await own(browser);
        await edit(it.page, 'Golive Renamed');
        await card(it.page).getByRole('button', { name: 'Cancel' }).click();
        await it.page.waitForTimeout(3000);
        expect(await stored(it)).toBe(it.who);
    });
});

test.describe('S11 clear the evaluations', () => {
    const clear = page => card(page).getByRole('button', { name: 'Clear evaluations' });
    test('happy: ranking, tag and remarks go, on this board only', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:merge', '@GUIDE:merge', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const it = await own(browser);
        const others = await it.others();
        const was = await it.mine();
        await clear(it.page).click();
        await card(it.page).getByRole('button', { name: 'Clear', exact: true }).click();
        await expect.poll(it.mine, { timeout: 30_000 }).not.toBe(was);
        expect(await it.others()).toBe(others);
    });
    test('bad: Keep changes nothing', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:merge', '@GUIDE:merge', '@SPECS:ranking', '@GUIDE:ranking'] }, async ({ browser }) => {
        const it = await own(browser);
        const was = await it.mine();
        await clear(it.page).click();
        await card(it.page).getByRole('button', { name: 'Keep' }).click();
        await it.page.waitForTimeout(3000);
        expect(await it.mine()).toBe(was);
    });
    test('bad: Undo brings the cleared ranking back', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:merge', '@GUIDE:merge', '@SPECS:ranking', '@GUIDE:ranking', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
        const it = await own(browser);
        const before = await names(it.page);
        await clear(it.page).click();
        await card(it.page).getByRole('button', { name: 'Clear', exact: true }).click();
        await expect.poll(() => names(it.page, 1)).not.toEqual(before.slice(0, 1));
        await it.page.getByRole('button', { name: 'Undo', exact: true }).click();
        await expect.poll(() => names(it.page)).toEqual(before);
    });
});

test.describe('S14 undo', () => {
    const undo = page => page.getByRole('button', { name: 'Undo', exact: true });
    test('happy: a drag is taken back, kept after a reload', { tag: ['@SPECS:ranking', '@GUIDE:ranking', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
        const it = await own(browser);
        const before = await names(it.page);
        await dragTo(it.page, rows(it.page).nth(2), rows(it.page).nth(0));
        await expect.poll(() => names(it.page)).not.toEqual(before);
        await undo(it.page).click();
        await expect.poll(() => names(it.page)).toEqual(before);
        await it.page.waitForTimeout(3000);
        await again(it);
        /* The names are on screen before the board is read: see the S2 test on that. */
        await expect(rows(it.page).first().locator('.scouting-rank-num')).not.toHaveText('???', { timeout: 30_000 });
        await expect.poll(() => names(it.page)).toEqual(before);
    });
    test('bad: nothing to undo after a reload', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:ranking', '@GUIDE:ranking', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
        const it = await own(browser);
        await again(it);
        if (await undo(it.page).count()) await expect(undo(it.page)).toBeDisabled();
    });
    test('bad: it does not take back what another tab did since', { tag: ['@SPECS:ranking', '@GUIDE:ranking', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
        const it = await own(browser);
        const before = await names(it.page);
        await dragTo(it.page, rows(it.page).nth(2), rows(it.page).nth(0));
        await it.page.waitForTimeout(3000);
        const second = await it.page.context().newPage();
        await second.setViewportSize({ width: 1800, height: 1400 });
        await second.goto(`/?view=scouting&board=${it.id}`);
        await loaded(second, ME);
        await expect(rows(second).first()).toBeVisible({ timeout: 45_000 });
        await dragTo(second, rows(second).nth(5), rows(second).nth(3));
        await second.waitForTimeout(3000);
        const theirs = await names(second);
        expect(theirs.indexOf(before[5])).toBe(3);
        await expect.poll(() => names(it.page), { timeout: 30_000 }).toEqual(theirs);
        await it.page.waitForTimeout(2000);
        await expect(undo(it.page)).toBeDisabled();
        expect((await names(it.page)).indexOf(before[5])).toBe(3);
    });
});

test('S2 bad: after a reload the first ranking shown carries ranks, on a slow line', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:ranking', '@GUIDE:ranking', '@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
    const it = await own(browser);
    await it.page.addInitScript(() => {
        new MutationObserver((_, seen) => {
            const rank = document.querySelector('.scouting-rank-list .scouting-rank-row .scouting-rank-num');
            if (!rank) return;
            window.__firstRank = rank.textContent;
            seen.disconnect();
        }).observe(document, { childList: true, subtree: true });
    });
    await it.page.route(/127\.0\.0\.1:808\d/, async (route) => {
        await new Promise(r => setTimeout(r, 1500));
        await route.continue().catch(() => {});
    });
    await it.page.reload();
    await expect.poll(() => it.page.evaluate(() => window.__firstRank ?? null), { timeout: 60_000 }).not.toBeNull();
    expect(await it.page.evaluate(() => window.__firstRank)).not.toBe('???');
});
