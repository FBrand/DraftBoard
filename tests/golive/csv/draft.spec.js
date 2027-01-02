/** Draft on the CSV build: a visitor on a private draft. Rows D1 to D7, D9 to D12. */
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { example, serve, open, loaded } from '../../csv/helpers';
import { dragTo } from '../../fast/helpers';
import { inStore } from '../../support/kept';
import { ownPicks } from '../../support/ownDraft';
import { more, moreItem, openMore, ownBoard, pickBoard } from '../../support/header';

const headline = page => page.locator('.pick-info:visible').first();
const available = page => page.locator('.left-panel .player-card:not(.drafted)');
const nameOf = async card => (await card.locator('.player-name').first().innerText()).trim();
const undo = page => page.getByRole('button', { name: 'Undo', exact: true });
const taken = async page => (await ownPicks(page)).filter(p => p.pickNumber !== 'UDFA')
    .sort((a, b) => a.pickNumber - b.pickNumber).map(p => `${p.pickNumber} ${p.name}`);
const stored = (page, list) => expect.poll(() => taken(page), { timeout: 30_000 }).toEqual(list);
const reload = async page => { await page.reload(); await loaded(page); };
const file = (name, text) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });

/** The folder without its picks: a draft before its first one. */
async function fresh(page) {
    const files = example();
    delete files['2026/picks.csv'];
    await serve(page, files);
    await open(page, 'draft');
    await expect(headline(page)).toContainText('#1');
}
async function alone(page) {
    await fresh(page);
    await more(page, 'Run private Draft');
    await expect(page.locator('.lead-control')).toHaveText('Your own draft');
}
async function picks(page, n) {
    const names = [];
    for (let i = 1; i <= n; i++) {
        names.push(await nameOf(available(page).nth(1)));
        await available(page).nth(1).click();
        await expect(headline(page)).toContainText(`#${i + 1}`);
    }
    await stored(page, names.map((name, i) => `${i + 1} ${name}`));
    return names;
}

test.describe('D1 pick from the list', () => {
    test('happy: the pick is kept in this browser, after a reload too', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        await picks(page, 1);
        await reload(page);
        await expect(headline(page)).toContainText('#2');
    });
    test('bad: before "Run private Draft" a click takes nobody and says why', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await fresh(page);
        await available(page).nth(1).click();
        await expect(page.getByRole('status')).toContainText('You are following the official draft');
        await expect(headline(page)).toContainText('#1');
        expect(await taken(page)).toEqual([]);
    });
    test('bad: a double click takes one player', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        const name = await nameOf(available(page).nth(1));
        await available(page).nth(1).dblclick();
        await page.waitForTimeout(2000);
        await stored(page, [`1 ${name}`]);
    });
});

const search = page => page.getByLabel('Search players by name or position');
/** Name and position of every card in the list. */
const listed = page => available(page).evaluateAll(cards => cards.map(c => ({
    name: c.querySelector('.player-name').textContent.trim(),
    text: c.textContent,
})));

test.describe('D1 search the list', () => {
    test('happy: by name, and a pick made while searching takes that player', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        const name = await nameOf(available(page).nth(3));
        await search(page).fill(name.toUpperCase());
        await expect(available(page)).toHaveCount(1);
        await available(page).first().click();
        await stored(page, [`1 ${name}`]);
    });
    test('happy: by position, only that position is listed', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        const all = await available(page).count();
        await search(page).fill('qb');
        await expect.poll(() => available(page).count()).toBeLessThan(all);
        const found = await listed(page);
        expect(found.length).toBeGreaterThan(0);
        for (const one of found) expect(one.text.replace(one.name, ''), one.name).toContain('QB');
    });
    test('bad: a search that matches nobody says so and takes nobody', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        await search(page).fill('zzzz nobody');
        await expect(page.locator('.left-panel .no-results')).toContainText('No players matching "zzzz nobody"');
        await expect(available(page)).toHaveCount(0);
        expect(await taken(page)).toEqual([]);
        await search(page).fill('');
        await expect(available(page).first()).toBeVisible();
    });
    test('bad: somebody already taken is not listed by a search', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        const name = await nameOf(available(page).nth(1));
        await available(page).nth(1).click();
        await stored(page, [`1 ${name}`]);
        await search(page).fill(name);
        await expect(page.locator('.left-panel .player-card')).toHaveCount(0, { timeout: 30_000 });
    });
});

const unranked = async (page, name) => {
    await page.getByRole('button', { name: '+ Draft Unranked Player' }).click();
    await page.getByLabel('Player Name', { exact: true }).fill(name);
    await page.getByLabel('Position', { exact: true }).fill('QB');
};
const submit = page => page.locator('.modal-content').getByRole('button', { name: 'Draft', exact: true });

test.describe('D2 draft an unranked player', () => {
    test('happy: somebody new gets the pick', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:add-players', '@GUIDE:add-players', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        await unranked(page, 'Golive Unknown');
        await submit(page).click();
        await stored(page, ['1 Golive Unknown']);
        await reload(page);
        await expect(headline(page)).toContainText('#2');
    });
    test('bad: without a name nothing can be drafted', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:add-players', '@GUIDE:add-players', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        await unranked(page, '   ');
        await expect(submit(page)).toBeDisabled();
        await page.locator('.modal-content').getByRole('button', { name: 'Cancel' }).click();
        expect(await taken(page)).toEqual([]);
    });
    test('bad: somebody already picked is not taken twice', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:add-players', '@GUIDE:add-players', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        const [name] = await picks(page, 1);
        await unranked(page, name);
        await expect(submit(page)).toBeDisabled();
        await page.getByRole('option', { name: new RegExp(name) }).first().click();
        await submit(page).click();
        await page.waitForTimeout(2000);
        expect(await taken(page)).toEqual([`1 ${name}`]);
    });
});

const swap = async (page, name) => {
    await page.getByRole('button', { name: 'Swap the player at pick 1', exact: true }).click();
    await page.getByLabel('Player Name', { exact: true }).fill(name);
    await page.getByLabel('Position', { exact: true }).fill('QB');
};
const swapButton = page => page.getByRole('button', { name: 'Swap', exact: true });

test.describe('D3 swap a pick', () => {
    test('happy: the number stays, the player changes', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        const [, second] = await picks(page, 2);
        await swap(page, 'Golive Swapped');
        await swapButton(page).click();
        await stored(page, ['1 Golive Swapped', `2 ${second}`]);
        await reload(page);
        await expect(headline(page)).toContainText('#3');
    });
    test('bad: cancel changes nothing', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        const [first] = await picks(page, 1);
        await swap(page, 'Golive Swapped');
        await page.locator('.modal-content').getByRole('button', { name: 'Cancel' }).click();
        await page.waitForTimeout(2000);
        expect(await taken(page)).toEqual([`1 ${first}`]);
    });
    test('bad: a player who already has a pick cannot be swapped in', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        const [first, second] = await picks(page, 2);
        await swap(page, second);
        await page.getByRole('option', { name: new RegExp(second) }).first().click();
        await expect(page.getByText('He already has a pick.')).toBeVisible();
        await expect(swapButton(page)).toBeDisabled();
        expect(await taken(page)).toEqual([`1 ${first}`, `2 ${second}`]);
    });
});

test.describe('D4 undo', () => {
    test('happy: the latest pick comes back and stays back', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft', '@SPECS:undo', '@GUIDE:undo'] }, async ({ page }) => {
        await alone(page);
        const [first] = await picks(page, 3);
        await undo(page).click();
        await undo(page).click();
        await stored(page, [`1 ${first}`]);
        await reload(page);
        await expect(headline(page)).toContainText('#2');
    });
    test('bad: with nothing to take back it does nothing', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft', '@SPECS:undo', '@GUIDE:undo'] }, async ({ page }) => {
        await alone(page);
        await undo(page).click();
        await page.waitForTimeout(2000);
        await expect(headline(page)).toContainText('#1');
        expect(await taken(page)).toEqual([]);
    });
    test('bad: while following, undo is off', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft', '@SPECS:undo', '@GUIDE:undo'] }, async ({ page }) => {
        await fresh(page);
        await expect(undo(page)).toBeDisabled();
    });
});

const ours = page => page.locator('.our-picks-tracker .pick-pill');
const ourStored = page => inStore(page, () => JSON.parse(localStorage.getItem('own_draft_s_2026') ?? '{}').ourPicksLeft ?? null);
const updatePicks = async (page, text) => {
    await more(page, 'Update Our Picks');
    await page.locator('.modal-content textarea').fill(text);
};

test.describe('D5 update our picks', () => {
    test('happy: the list is shown and kept', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        await updatePicks(page, '4, 40');
        await page.getByRole('button', { name: 'Save Changes' }).click();
        await expect(ours(page)).toHaveText(['#4', '#40']);
        await reload(page);
        await expect(ours(page)).toHaveText(['#4', '#40']);
    });
    test('bad: cancel keeps the old list', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        const before = await ours(page).allInnerTexts();
        await updatePicks(page, '4, 40');
        await page.locator('.modal-content').getByRole('button', { name: 'Cancel' }).click();
        await expect(ours(page)).toHaveText(before);
    });
    /* sessionSerializer.js: "A pick is 1 or more". */
    test('bad: only pick numbers that can exist are kept, each once', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        await updatePicks(page, 'abc, 0, -3, 12, 12, 9999');
        const before = await ourStored(page);
        await page.getByRole('button', { name: 'Save Changes' }).click();
        const window_ = page.locator('.modal-content');
        await expect(window_).toContainText('Not a pick');
        await expect(window_).toContainText('Twice: 12');
        expect(await ourStored(page)).toEqual(before);
        await window_.locator('textarea').fill('12');
        await page.getByRole('button', { name: 'Save Changes' }).click();
        await expect.poll(() => ourStored(page)).toEqual([12]);
    });
});

const exportPicks = async page => {
    const download = page.waitForEvent('download');
    await more(page, 'Export Picks');
    return readFileSync(await (await download).path(), 'utf8');
};
const load = async (page, text) => {
    const chooser = page.waitForEvent('filechooser');
    await more(page, 'Load Picks');
    await (await chooser).setFiles(file('picks.csv', text));
};
const review = page => page.locator('.modal-content.add-prospects');

test.describe('D6 export and load picks', () => {
    test('happy: what was exported comes back after an undo', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:files', '@GUIDE:files', '@SPECS:draft', '@GUIDE:draft', '@SPECS:undo', '@GUIDE:undo'] }, async ({ page }) => {
        await alone(page);
        const names = await picks(page, 2);
        const saved = await exportPicks(page);
        await undo(page).click();
        await undo(page).click();
        await stored(page, []);
        await load(page, saved);
        await review(page).getByRole('button', { name: 'Import', exact: true }).click();
        await stored(page, names.map((n, i) => `${i + 1} ${n}`));
    });
    test('bad: a file that is not a picks file writes nothing by itself', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:files', '@GUIDE:files', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        const [first] = await picks(page, 1);
        await load(page, '<html><body>not a csv</body></html>');
        await expect(page.locator('body')).toContainText('No picks found');
        await expect(review(page)).toHaveCount(0);
        expect(await taken(page)).toEqual([`1 ${first}`]);
    });
    /* SPEC §4: "Collisions ... are flagged and block submission". */
    test('bad: one player twice in the file blocks the import', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:files', '@GUIDE:files', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        await load(page, ['name,position,overall,team', 'Fernando Mendoza,QB,1,LV', 'Fernando Mendoza,QB,2,NYJ'].join('\n'));
        const lists = review(page).getByRole('listbox');
        await expect(lists).toHaveCount(2);
        // The man himself for the first line; the second says whose it already is.
        await lists.nth(0).getByRole('option').nth(1).click();
        await lists.nth(1).getByRole('option').nth(1).click();
        await expect(review(page)).toContainText('same as #1');
        await expect(review(page).getByRole('button', { name: 'Import', exact: true })).toBeDisabled();
        expect(await taken(page)).toEqual([]);
    });

    /* The user, 30 Dec: a file with two different players on one pick number is to be blocked. */
    test('bad: two players on one pick number block the import', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:files', '@GUIDE:files', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        await load(page, ['name,position,overall,team', 'Fernando Mendoza,QB,1,LV', 'Arvell Reese,EDGE,1,NYJ'].join('\n'));
        const lists = review(page).getByRole('listbox');
        await expect(lists).toHaveCount(2);
        await lists.nth(0).getByRole('option').nth(1).click();
        await lists.nth(1).getByRole('option').nth(1).click();
        await expect(review(page).getByRole('button', { name: 'Import', exact: true })).toBeDisabled();
        expect(await taken(page)).toEqual([]);
    });

    test('bad: cancelling the review changes nothing', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:files', '@GUIDE:files', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        const [first] = await picks(page, 2);
        const saved = await exportPicks(page);
        await undo(page).click();
        await stored(page, [`1 ${first}`]);
        await load(page, saved);
        await review(page).getByRole('button', { name: 'Cancel' }).click();
        await page.waitForTimeout(2000);
        expect(await taken(page)).toEqual([`1 ${first}`]);
    });
});

const boardSize = page => page.evaluate(() => {
    document.body.classList.add('export-mode');
    const el = document.querySelector('.center-board-container');
    const size = { width: el.scrollWidth * 1.5, height: el.scrollHeight * 1.5 };
    document.body.classList.remove('export-mode');
    return size;
});
const image = async page => {
    const download = page.waitForEvent('download', { timeout: 90_000 });
    await more(page, 'Export Board Image');
    const bytes = readFileSync(await (await download).path());
    for (let i = 2; i < bytes.length;) {
        const marker = bytes[i + 1];
        if (marker >= 0xc0 && marker <= 0xc3) return { height: bytes.readUInt16BE(i + 5), width: bytes.readUInt16BE(i + 7) };
        i += 2 + bytes.readUInt16BE(i + 2);
    }
    throw new Error('no frame in the JPEG');
};

test.describe('D7 export the board as an image', () => {
    test('happy: the picture is the whole board', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:files', '@GUIDE:files', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        const want = await boardSize(page);
        const got = await image(page);
        expect(Math.abs(got.width - want.width)).toBeLessThan(4);
        expect(Math.abs(got.height - want.height)).toBeLessThan(4);
    });
    test('bad: a failed export says so, gives no file and leaves the page as it was', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:files', '@GUIDE:files', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        const downloads = [];
        page.on('download', d => downloads.push(d));
        await page.route(/html2canvas/, route => route.abort());
        await more(page, 'Export Board Image');
        await expect(page.getByRole('status').filter({ hasText: 'Could not generate the board image' })).toBeVisible();
        expect(downloads).toEqual([]);
        await expect(page.locator('body')).not.toHaveClass(/export-mode/);
    });
    test('bad: scrolled down, the picture cuts nothing off', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:files', '@GUIDE:files', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        await page.setViewportSize({ width: 800, height: 500 });
        await page.locator('.board-row').last().scrollIntoViewIfNeeded();
        const want = await boardSize(page);
        const got = await image(page);
        expect(got.width).toBeGreaterThan(want.width - 4);
        expect(got.height).toBeGreaterThan(want.height - 4);
    });
});

test.describe('D9 private draft', () => {
    test('happy: run private, follow and run private again keeps the picks', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ page }) => {
        await alone(page);
        await picks(page, 1);
        await more(page, 'Follow the official draft');
        await expect(headline(page)).toContainText('#1');
        await more(page, 'Run private Draft');
        await expect(headline(page)).toContainText('#2');
    });
    test('happy: continuing the official draft replaces the private one', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ page }) => {
        await alone(page);
        await picks(page, 1);
        await more(page, 'Follow the official draft');
        await more(page, 'Continue official Draft as private');
        await page.getByRole('button', { name: 'Continue', exact: true }).click();
        await stored(page, []);
        await reload(page);
        await expect(headline(page)).toContainText('#1');
    });
    test('bad: cancelling "continue" keeps the private picks', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ page }) => {
        await alone(page);
        const [first] = await picks(page, 1);
        await more(page, 'Follow the official draft');
        await more(page, 'Continue official Draft as private');
        await page.getByRole('button', { name: 'Cancel' }).click();
        await stored(page, [`1 ${first}`]);
    });
});

test.describe('D9 private draft, what must not happen', () => {
    test('bad: a private pick is not shown once back on the official draft', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ page }) => {
        await alone(page);
        const [first] = await picks(page, 1);
        await more(page, 'Follow the official draft');
        await expect(headline(page)).toContainText('#1');
        await expect(page.locator('.left-panel .player-card.drafted')).toHaveCount(0);
        await stored(page, [`1 ${first}`]);
    });
    test('bad: after a reload it is still following and a click takes nobody', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ page }) => {
        await alone(page);
        const [first] = await picks(page, 1);
        await more(page, 'Follow the official draft');
        await reload(page);
        await expect(headline(page)).toContainText('#1');
        await available(page).nth(1).click();
        await expect(page.getByRole('status').filter({ hasText: 'You are following the official draft' })).toBeVisible();
        expect(await taken(page)).toEqual([`1 ${first}`]);
    });
    test('bad: with no private draft, "continue" is not offered', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ page }) => {
        await fresh(page);
        await openMore(page);
        await expect(moreItem(page, 'Run private Draft')).toBeVisible();
        await expect(moreItem(page, 'Continue official Draft as private')).toHaveCount(0);
    });
});

/** A visitor on a board of their own, on the draft screen. */
async function ownBoardOnDraft(page) {
    await open(page, 'scouting');
    await ownBoard(page);
    await page.locator('.view-tabbar button', { hasText: 'Draft Board' }).click();
    await more(page, 'Run private Draft');
    // A new board is the one on screen.
    await expect(page.getByRole('group', { name: 'Board' })).toContainText('Mine');
}
/** What this browser holds of the board made here: the CSV build keeps own work apart. */
const entries = page => inStore(page, () => {
    const mine = JSON.parse(localStorage.getItem('db_own_csv_v1') ?? '{}').mine ?? {};
    const [id] = Object.entries(mine.boards ?? {}).find(([, b]) => b.l === 'Mine');
    return JSON.stringify(mine[`boards/${id}/entries`]);
});
/* A row that is on the screen as it is: a drag that has to scroll can land a row further. */
const drag = page => dragTo(page, page.locator('.board-row .player-card').first(),
    page.locator('.board-row').nth(1).locator('.slot-cell').first());

test.describe('D10 edit the board on the draft screen', () => {
    test('happy: a dragged card stays where it was put', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:csv', '@GUIDE:csv', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await ownBoardOnDraft(page);
        const before = await entries(page);
        await more(page, /Edit Board/);
        await page.getByRole('button', { name: /Full Board/ }).click();
        const rows = page.locator('.board-row');
        const name = await nameOf(rows.first().locator('.player-card').first());
        const beside = await nameOf(rows.nth(1).locator('.player-card').first());
        await expect(rows.nth(1).locator('.slot-cell').first()).toBeInViewport({ ratio: 0.9 });
        await drag(page);
        await expect.poll(() => entries(page)).not.toBe(before);
        await reload(page);
        await expect(rows.filter({ hasText: beside }).first()).toContainText(name);
    });
    test('bad: without "Edit Board" a drag moves nobody', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await ownBoardOnDraft(page);
        const before = await entries(page);
        await page.getByRole('button', { name: /Full Board/ }).click();
        await drag(page);
        await page.waitForTimeout(2000);
        expect(await entries(page)).toBe(before);
    });
    test('bad: a published board is not offered for editing', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        await pickBoard(page, 'Dan');
        await openMore(page);
        await expect(moreItem(page, 'Export Picks')).toBeVisible();
        await expect(moreItem(page, /Edit Board/)).toHaveCount(0);
    });
});

test.describe('D11 full board', () => {
    test('happy: it hides the panels, stays after a reload and comes back', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await alone(page);
        await page.getByRole('button', { name: /Full Board/ }).click();
        await expect(page.locator('.left-panel')).toHaveCount(0);
        await reload(page);
        await expect(page.locator('.board-row').first()).toBeVisible();
        await expect(page.locator('.left-panel')).toHaveCount(0);
        await page.getByRole('button', { name: /Exit Full Board/ }).click();
        await expect(page.locator('.left-panel')).toBeVisible();
    });
});

test.describe('D11 side panels on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 } });
    const rankings = page => page.getByRole('button', { name: 'Toggle Rankings' });
    test('bad: the tabs still work with a panel open', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await fresh(page);
        await rankings(page).click();
        await expect(page.locator('.left-sidebar-wrapper.mobile-open')).toBeVisible();
        await page.locator('.view-tabbar button', { hasText: 'Scouting' }).click();
        await expect(page.locator('.sg-row').first()).toBeVisible();
    });
    test('bad: a card opened from a panel lies over it and closes', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:player-card', '@GUIDE:player-card', '@SPECS:draft', '@GUIDE:draft'] }, async ({ page }) => {
        await fresh(page);
        await rankings(page).click();
        await available(page).first().click({ button: 'right' });
        await expect(page.locator('.scouting-modal-box')).toBeVisible();
        await page.locator('.modal-overlay').click({ position: { x: 5, y: 5 } });
        await expect(page.locator('.scouting-modal-box')).toHaveCount(0);
    });
});

test.describe('D12 reset the draft', () => {
    test('happy: it says how many and clears them', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft', '@SPECS:undo', '@GUIDE:undo'] }, async ({ page }) => {
        await alone(page);
        await picks(page, 2);
        await more(page, 'Reset Draft');
        await expect(page.locator('.reset-dialog')).toContainText(/clears 2 picks/);
        await page.getByLabel('Back up first').uncheck();
        await page.getByRole('button', { name: 'Reset', exact: true }).click();
        await stored(page, []);
        await reload(page);
        await expect(headline(page)).toContainText('#1');
    });
    test('bad: Escape closes it and keeps every pick', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft', '@SPECS:undo', '@GUIDE:undo'] }, async ({ page }) => {
        await alone(page);
        const [a] = await picks(page, 1);
        await more(page, 'Reset Draft');
        await expect(page.locator('.reset-dialog')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('.reset-dialog')).toHaveCount(0);
        await page.waitForTimeout(2000);
        expect(await taken(page)).toEqual([`1 ${a}`]);
    });
    test('bad: cancel keeps every pick', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:draft', '@GUIDE:draft', '@SPECS:undo', '@GUIDE:undo'] }, async ({ page }) => {
        await alone(page);
        const [a, b] = await picks(page, 2);
        await more(page, 'Reset Draft');
        await page.locator('.reset-dialog').getByRole('button', { name: 'Cancel' }).click();
        await page.waitForTimeout(2000);
        expect(await taken(page)).toEqual([`1 ${a}`, `2 ${b}`]);
    });
});
