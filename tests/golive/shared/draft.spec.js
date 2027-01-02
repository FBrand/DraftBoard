/** Batch 1, Draft: rows D1 to D12 of tests/golive/INVENTORY.md. Desktop, shared build. */
import { readFileSync } from 'node:fs';
import { collection, doc, patch, put, putAll } from '../../shared/emulator.mjs';
import { test, expect, open, pick, loaded, signIn, rollOver, openSeasons, reloads } from '../../shared/harness';
import { more, moreItem, openMore, pickBoard } from '../../support/header';
import { dragTo } from '../../fast/helpers';

const LEAD = 'lead@example.com';
const OTHER = 'second@example.com';
const PICKS = [9, 29];
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const headline = page => page.locator('.pick-info:visible').first();
const available = page => page.locator('.left-panel .player-card:not(.drafted)');
const nameOf = async card => (await card.locator('.player-name').first().innerText()).trim();
const undo = page => page.getByRole('button', { name: 'Undo', exact: true });
const clock = async () => (await doc(`draft_state/${await season()}`)).value;
/** The picks written on the players: "1 Name", in order. */
const taken = async () => Object.values(await collection('players'))
    .filter(p => p.y === 2026 && p.k != null).sort((a, b) => a.k - b.k).map(p => `${p.k} ${p.n}`);
const signed = async () => Object.values(await collection('players'))
    .filter(p => p.y === 2026 && p.u === true).map(p => p.n).sort();
const stored = list => expect.poll(taken, { timeout: 30_000 }).toEqual(list);
const reload = async (page, email) => { await page.reload({ waitUntil: 'commit' }); await loaded(page, email); };
const file = (name, text) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });

/** The database alone cannot be reached; the app's own files still can. */
const DB = /127\.0\.0\.1:808\d/;
async function cutOff(page) {
    await page.route(DB, route => route.abort());
    await page.context().setOffline(true);
}
async function online(page) {
    await page.context().setOffline(false);
    await page.unroute(DB);
}
const unsaved = page => page.locator('.sync-status');
const uidOf = async email => Object.entries(await collection('authors')).find(([, a]) => a.e === email)[0];

/** The 2026 draft before its first pick, as the show's season. */
async function freshDraft() {
    const s = await season();
    await put('settings/show', { s });
    await putAll(Object.entries(await collection('players')).filter(([, p]) => p.y === 2026)
        .map(([id, p]) => [`players/${id}`,
            Object.fromEntries(Object.entries(p).filter(([k]) => !['y', 'k', 't', 'u', 'd'].includes(k)))]));
    await put(`draft_state/${s}`, { value: { currentPick: 1, ourPicksLeft: PICKS, remotePicks: [] } });
}

async function lead(browser, email = LEAD) {
    const it = await open(browser, { email });
    await more(it.page, 'Run official Draft');
    await expect(it.page.locator('.lead-control')).toHaveText('You are leading', { timeout: 30_000 });
    return it;
}

/** Makes `n` picks and returns their names. */
async function picks(page, n) {
    const names = [];
    for (let i = 1; i <= n; i++) {
        names.push(await nameOf(available(page).nth(1)));
        await pick(page);
        await expect(headline(page)).toContainText(`#${i + 1}`);
    }
    await stored(names.map((name, i) => `${i + 1} ${name}`));
    return names;
}

test.beforeEach(freshDraft);

test.describe('D1 pick from the list', () => {
    test('happy: the lead\x27s click takes the player, for a follower too and after a reload', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { page: viewer } = await open(browser);
        const { page } = await lead(browser);
        const [name] = await picks(page, 1);
        await expect(headline(viewer)).toContainText('#2');
        await reload(page, LEAD);
        await expect(headline(page)).toContainText('#2');
        await expect(available(page).filter({ hasText: name })).toHaveCount(0);
    });

    test('bad: a follower\x27s click takes nobody and says why', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { page: leading } = await lead(browser);
        await expect(leading.locator('.lead-control')).toHaveText('You are leading');
        const { page } = await open(browser);
        await pick(page);
        await expect(page.getByRole('status')).toContainText('You are following the official draft');
        await expect(headline(page)).toContainText('#1');
        expect(await taken()).toEqual([]);
    });

    test('bad: a double click takes one player, not the one below him too', { tag: ['@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        const name = await nameOf(available(page).nth(1));
        await available(page).nth(1).dblclick();
        await expect(headline(page)).toContainText('#2');
        await page.waitForTimeout(2000);
        await stored([`1 ${name}`]);
        await expect.poll(async () => (await clock()).currentPick, { timeout: 30_000 }).toBe(2);
    });
});

const search = page => page.getByLabel('Search players by name or position');
/** Name and position of every card in the list. */
const listed = page => available(page).evaluateAll(cards => cards.map(c => ({
    name: c.querySelector('.player-name').textContent.trim(),
    text: c.textContent,
})));

test.describe('D1 search the list', () => {
    test('happy: by name, and a pick made while searching takes that player', { tag: ['@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        const name = await nameOf(available(page).nth(3));
        await search(page).fill(name.toUpperCase());
        await expect(available(page)).toHaveCount(1);
        await available(page).first().click();
        await stored([`1 ${name}`]);
    });
    test('happy: by position, only that position is listed', { tag: ['@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        const all = await available(page).count();
        await search(page).fill('qb');
        await expect.poll(() => available(page).count()).toBeLessThan(all);
        const found = await listed(page);
        expect(found.length).toBeGreaterThan(0);
        for (const one of found) expect(one.text.replace(one.name, ''), one.name).toContain('QB');
    });
    test('bad: a search that matches nobody says so and takes nobody', { tag: ['@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await search(page).fill('zzzz nobody');
        await expect(page.locator('.left-panel .no-results')).toContainText('No players matching "zzzz nobody"');
        await expect(available(page)).toHaveCount(0);
        expect(await taken()).toEqual([]);
        await search(page).fill('');
        await expect(available(page).first()).toBeVisible();
    });
    test('bad: somebody already taken is not listed by a search', { tag: ['@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        const name = await nameOf(available(page).nth(1));
        await available(page).nth(1).click();
        await stored([`1 ${name}`]);
        await search(page).fill(name);
        await expect(page.locator('.left-panel .player-card')).toHaveCount(0, { timeout: 30_000 });
    });
});

const unranked = async (page, name, position = 'QB') => {
    await page.getByRole('button', { name: '+ Draft Unranked Player' }).click();
    await page.getByLabel('Player Name', { exact: true }).fill(name);
    await page.getByLabel('Position', { exact: true }).fill(position);
};
const submitDraft = page => page.locator('.modal-content').getByRole('button', { name: 'Draft', exact: true });
const players = async name => Object.values(await collection('players')).filter(p => p.n === name);

test.describe('D2 draft an unranked player', () => {
    test('happy: somebody new is recorded once, with the pick', { tag: ['@SPECS:add-players', '@GUIDE:add-players', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await unranked(page, 'Golive Unknown');
        await submitDraft(page).click();
        await stored(['1 Golive Unknown']);
        expect(await players('Golive Unknown')).toHaveLength(1);
        await reload(page, LEAD);
        await expect(headline(page)).toContainText('#2');
    });

    test('bad: without a name or a position nothing can be drafted', { tag: ['@SPECS:add-players', '@GUIDE:add-players', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await unranked(page, '   ');
        await expect(submitDraft(page)).toBeDisabled();
        await page.getByLabel('Player Name', { exact: true }).fill('Golive Unknown');
        await page.getByLabel('Position', { exact: true }).fill('');
        await expect(submitDraft(page)).toBeDisabled();
        await page.locator('.modal-content').getByRole('button', { name: 'Cancel' }).click();
        expect(await players('Golive Unknown')).toEqual([]);
        expect(await taken()).toEqual([]);
    });

    test('bad: the name of somebody already picked does not take him twice', { tag: ['@SPECS:add-players', '@GUIDE:add-players', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        const [name] = await picks(page, 1);
        await unranked(page, name);
        await expect(page.locator('.modal-content .review')).toContainText(/perfect match|Pick the player/);
        await expect(page.locator('.modal-content')).toContainText('Pick the player, or');
        await expect(submitDraft(page)).toBeDisabled();
        // Choosing the man himself opens the button; the pick is still refused.
        await page.getByRole('option', { name: new RegExp(name) }).first().click();
        await submitDraft(page).click();
        await expect(page.locator('.modal-content')).toHaveCount(0);
        await page.waitForTimeout(2000);
        expect(await taken()).toEqual([`1 ${name}`]);
        expect((await clock()).currentPick).toBe(2);
        expect(await players(name)).toHaveLength(1);
    });
});

const openSwap = async (page, n) => {
    await page.getByRole('button', { name: `Swap the player at pick ${n}`, exact: true }).click();
};
const swapButton = page => page.getByRole('button', { name: 'Swap', exact: true });

test.describe('D3 swap a pick', () => {
    test('happy: the number stays, the player changes', { tag: ['@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await picks(page, 2);
        const second = (await taken())[1];
        await openSwap(page, 1);
        await page.getByLabel('Player Name', { exact: true }).fill('Golive Swapped');
        await page.getByLabel('Position', { exact: true }).fill('QB');
        await swapButton(page).click();
        await stored(['1 Golive Swapped', second]);
        await reload(page, LEAD);
        await expect(headline(page)).toContainText('#3');
        expect(await taken()).toEqual(['1 Golive Swapped', second]);
    });

    test('bad: cancel changes nothing', { tag: ['@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await picks(page, 1);
        const before = await taken();
        await openSwap(page, 1);
        await page.getByLabel('Player Name', { exact: true }).fill('Golive Swapped');
        await page.getByLabel('Position', { exact: true }).fill('QB');
        await page.locator('.modal-content').getByRole('button', { name: 'Cancel' }).click();
        await page.waitForTimeout(2000);
        expect(await taken()).toEqual(before);
        expect(await players('Golive Swapped')).toEqual([]);
    });

    test('bad: a player who already has a pick cannot be swapped in', { tag: ['@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        const [, second] = await picks(page, 2);
        const before = await taken();
        await openSwap(page, 1);
        await page.getByLabel('Player Name', { exact: true }).fill(second);
        await page.getByLabel('Position', { exact: true }).fill('QB');
        await page.getByRole('option', { name: new RegExp(second) }).first().click();
        await expect(page.getByText('He already has a pick.')).toBeVisible();
        await expect(swapButton(page)).toBeDisabled();
        expect(await taken()).toEqual(before);
    });
});

test.describe('D4 undo', () => {
    test('happy: the latest pick comes back, again and again, and stays back', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        const [first] = await picks(page, 3);
        await undo(page).click();
        await expect(headline(page)).toContainText('#3');
        await undo(page).click();
        await expect(headline(page)).toContainText('#2');
        await stored([`1 ${first}`]);
        await reload(page, LEAD);
        await expect(headline(page)).toContainText('#2');
    });

    test('bad: with nothing to take back it does nothing', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await undo(page).click();
        await page.waitForTimeout(2000);
        await expect(headline(page)).toContainText('#1');
        expect((await clock()).currentPick).toBe(1);
        expect(await taken()).toEqual([]);
    });

    test('bad: a follower cannot take back the lead\x27s pick', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
        const { page: leading } = await lead(browser);
        const { page } = await open(browser);
        const [first] = await picks(leading, 1);
        await expect(headline(page)).toContainText('#2');
        // SPEC §6: only the lead undoes.
        await expect(undo(page)).toBeDisabled();
        await page.waitForTimeout(2000);
        await expect(headline(page)).toContainText('#2');
        expect(await taken()).toEqual([`1 ${first}`]);
    });
});

const updatePicks = async (page, text) => {
    await more(page, 'Update Our Picks');
    await page.locator('.modal-content textarea').fill(text);
};
const ours = page => page.locator('.our-picks-tracker .pick-pill');

test.describe('D5 update our picks', () => {
    test('happy: the list is stored and shown, after a reload too', { tag: ['@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await updatePicks(page, '4, 40');
        await page.getByRole('button', { name: 'Save Changes' }).click();
        await expect(ours(page)).toHaveText(['#4', '#40']);
        await expect.poll(async () => (await clock()).ourPicksLeft).toEqual([4, 40]);
        await reload(page, LEAD);
        await expect(ours(page)).toHaveText(['#4', '#40']);
    });

    test('bad: cancel keeps the old list', { tag: ['@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await updatePicks(page, '4, 40');
        await page.locator('.modal-content').getByRole('button', { name: 'Cancel' }).click();
        await expect(ours(page)).toHaveText(['#9', '#29']);
        expect((await clock()).ourPicksLeft).toEqual(PICKS);
    });

    /* sessionSerializer.js: "A pick is 1 or more"; a pick 0 "could never come up and
     * could never be cleared". The same holds for a repeat and a number past the draft. */
    test('bad: only pick numbers that can exist are kept, each once', { tag: ['@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await updatePicks(page, 'abc, 0, -3, 12, 12, 9999');
        await page.getByRole('button', { name: 'Save Changes' }).click();
        const window_ = page.locator('.modal-content');
        await expect(window_).toContainText('Not a pick');
        await expect(window_).toContainText('Twice: 12');
        await page.waitForTimeout(2000);
        expect((await clock()).ourPicksLeft).toEqual(PICKS);
        await window_.locator('textarea').fill('12');
        await page.getByRole('button', { name: 'Save Changes' }).click();
        await expect.poll(async () => (await clock()).ourPicksLeft).toEqual([12]);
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
    test('happy: what was exported comes back after an undo', { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:draft', '@GUIDE:draft', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        // The first pick is one of ours, so "our picks left" has something to come back.
        await put(`draft_state/${await season()}`, { o: (await doc(`draft_state/${await season()}`)).o,
            value: { currentPick: 1, ourPicksLeft: [1, 29], remotePicks: [] } });
        await expect(page.locator('.our-picks-tracker .pick-pill')).toHaveText(['#1', '#29']);
        await picks(page, 2);
        const before = await taken();
        await expect.poll(async () => (await clock()).ourPicksLeft).toEqual([29]);
        const saved = await exportPicks(page);
        await undo(page).click();
        await undo(page).click();
        await stored([]);
        await expect.poll(async () => (await clock()).ourPicksLeft).toEqual([1, 29]);
        await load(page, saved);
        await review(page).getByRole('button', { name: 'Import', exact: true }).click();
        await stored(before);
        await expect(headline(page)).toContainText('#3');
        await expect.poll(async () => (await clock()).ourPicksLeft).toEqual([29]);
    });

    test('bad: a file that is not a picks file writes nothing by itself', { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await picks(page, 1);
        const before = await taken();
        await load(page, '<html><body>not a csv</body></html>');
        await expect(page.locator('body')).toContainText('No picks found');
        await expect(review(page)).toHaveCount(0);
        await page.waitForTimeout(3000);
        expect(await taken()).toEqual(before);
        expect(await clock()).toMatchObject({ currentPick: 2, ourPicksLeft: PICKS });
    });

    test('bad: a player nobody knows is added once, only after the review', { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await load(page, ['name,position,overall,team', 'Golive Stranger,QB,1,KC'].join('\n'));
        await expect(review(page).locator('input').first()).toHaveValue('Golive Stranger');
        expect(await players('Golive Stranger')).toEqual([]);
        await review(page).getByRole('button', { name: 'Import', exact: true }).click();
        await stored(['1 Golive Stranger']);
        expect(await players('Golive Stranger')).toHaveLength(1);
        await reload(page, LEAD);
        await expect(headline(page)).toContainText('#2');
    });

    /* SPEC §4: "Collisions ... are flagged and block submission". */
    test('bad: one player twice in the file blocks the import', { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await load(page, ['name,position,overall,team', 'Fernando Mendoza,QB,1,LV', 'Fernando Mendoza,QB,2,NYJ'].join('\n'));
        const lists = review(page).getByRole('listbox');
        await expect(lists).toHaveCount(2);
        // The man himself for the first line; the second says whose it already is.
        await lists.nth(0).getByRole('option').nth(1).click();
        await lists.nth(1).getByRole('option').nth(1).click();
        await expect(review(page)).toContainText('same as #1');
        await expect(review(page).getByRole('button', { name: 'Import', exact: true })).toBeDisabled();
        expect(await taken()).toEqual([]);
    });

    /* The user, 30 Dec: a file with two different players on one pick number is to be blocked. */
    test('bad: two players on one pick number block the import', { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await load(page, ['name,position,overall,team', 'Fernando Mendoza,QB,1,LV', 'Arvell Reese,EDGE,1,NYJ'].join('\n'));
        const lists = review(page).getByRole('listbox');
        await expect(lists).toHaveCount(2);
        await lists.nth(0).getByRole('option').nth(1).click();
        await lists.nth(1).getByRole('option').nth(1).click();
        await expect(review(page).getByRole('button', { name: 'Import', exact: true })).toBeDisabled();
        expect(await taken()).toEqual([]);
    });

    test('bad: cancelling the review changes nothing', { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await picks(page, 2);
        const before = await taken();
        const saved = await exportPicks(page);
        await undo(page).click();
        await stored([before[0]]);
        await load(page, saved);
        await review(page).getByRole('button', { name: 'Cancel' }).click();
        await page.waitForTimeout(2000);
        expect(await taken()).toEqual([before[0]]);
    });
});

/** Width and height out of a JPEG's frame header. */
const jpeg = bytes => {
    expect(bytes.subarray(0, 2).toString('hex')).toBe('ffd8');
    for (let i = 2; i < bytes.length;) {
        const marker = bytes[i + 1];
        if (marker >= 0xc0 && marker <= 0xc3) return { height: bytes.readUInt16BE(i + 5), width: bytes.readUInt16BE(i + 7) };
        i += 2 + bytes.readUInt16BE(i + 2);
    }
    throw new Error('no frame in the JPEG');
};
const image = async page => {
    const download = page.waitForEvent('download', { timeout: 90_000 });
    await more(page, 'Export Board Image');
    return jpeg(readFileSync(await (await download).path()));
};

/** The board's own size as the export lays it out, at the export's scale of 1.5. */
const boardSize = page => page.evaluate(() => {
    document.body.classList.add('export-mode');
    const el = document.querySelector('.center-board-container');
    const size = { width: el.scrollWidth * 1.5, height: el.scrollHeight * 1.5 };
    document.body.classList.remove('export-mode');
    return size;
});
const wholeBoard = async page => {
    const want = await boardSize(page);
    const got = await image(page);
    expect(Math.abs(got.width - want.width), `width ${got.width}, board ${want.width}`).toBeLessThan(4);
    expect(Math.abs(got.height - want.height), `height ${got.height}, board ${want.height}`).toBeLessThan(4);
};
/** Makes the export fail by keeping its library from loading. */
async function failedExport(page) {
    const downloads = [];
    page.on('download', d => downloads.push(d));
    await page.route(/html2canvas/, route => route.abort());
    await more(page, 'Export Board Image');
    await expect(page.getByRole('status').filter({ hasText: 'Could not generate the board image' })).toBeVisible();
    return downloads;
}

test.describe('D7 export the board as an image', () => {
    test('happy: the picture is the whole board', { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await wholeBoard(page);
    });

    test('bad: a failed export says so, gives no file and leaves the page as it was', { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        const downloads = await failedExport(page);
        await page.waitForTimeout(1500);
        expect(downloads).toEqual([]);
        await expect(page.locator('body')).not.toHaveClass(/export-mode/);
        await expect(page.locator('.left-panel')).toBeVisible();
    });

    test('bad: the failure message sends nobody to a button that is not there', { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await failedExport(page);
        const said = await page.getByRole('status').innerText();
        if (said.includes('Print Board')) await expect(page.getByRole('button', { name: 'Print Board' })).toBeVisible({ timeout: 2000 });
    });

    test('bad: scrolled down and across, the picture cuts nothing off', { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await page.setViewportSize({ width: 800, height: 500 });
        await page.locator('.board-row').last().scrollIntoViewIfNeeded();
        const want = await boardSize(page);
        const got = await image(page);
        expect(got.width).toBeGreaterThan(want.width - 4);
        expect(got.height).toBeGreaterThan(want.height - 4);
    });
});

const leader = async () => (await doc(`draft_state/${await season()}`)).o ?? null;
const control = page => page.locator('.lead-control');
/** A draft held by somebody who has since lost their access. */
async function goneLead() {
    await put('authors/gone-uid', { n: 'Gone Lead', e: 'gone@example.com' });
    await put(`draft_state/${await season()}`, { o: 'gone-uid', value: { currentPick: 1, ourPicksLeft: PICKS, remotePicks: [] } });
}
async function asAdmin(browser) {
    await put('admins/second@example.com', { addedBy: 'test-harness' });
    return open(browser, { email: OTHER });
}
const releaseTheirs = async page => {
    await more(page, 'Release their lead');
    await page.locator('.modal-content').getByRole('button', { name: 'Release their lead' }).click();
};

test.describe('D8a run the official draft', () => {
    test('happy: the claim is stored, seen by a second expert, and kept after a reload', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { page: other } = await open(browser, { email: OTHER });
        const { page, uid } = await lead(browser);
        await expect.poll(leader).toBe(uid);
        await expect(control(other)).toContainText('Following');
        await reload(page, LEAD);
        await expect(control(page)).toHaveText('You are leading');
    });

    test('bad: two experts at the same moment, one holds it and the other is told', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const a = await open(browser, { email: LEAD });
        const b = await open(browser, { email: OTHER });
        for (const { page } of [a, b]) {
            await openMore(page);
            await expect(moreItem(page, 'Run official Draft')).toBeVisible();
        }
        await Promise.all([a, b].map(({ page }) => moreItem(page, 'Run official Draft').click()));
        await expect.poll(leader, { timeout: 30_000 }).not.toBe(null);
        const holder = await leader();
        const [won, lost] = holder === a.uid ? [a, b] : [b, a];
        expect(holder).toBe(won.uid);
        await expect(control(won.page)).toHaveText('You are leading', { timeout: 30_000 });
        await expect(control(lost.page)).toContainText('Following', { timeout: 30_000 });
    });

    test('bad: while one leads, another is offered no way to take it', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { uid } = await lead(browser);
        const { page } = await open(browser, { email: OTHER });
        await expect(control(page)).toContainText('Following');
        await openMore(page);
        await expect(moreItem(page, 'Run private Draft')).toBeVisible();
        await expect(moreItem(page, 'Run official Draft')).toHaveCount(0);
        await expect(moreItem(page, 'Take the lead')).toHaveCount(0);
        expect(await leader()).toBe(uid);
    });
});

test.describe('D8b stop running it', () => {
    test('happy: the lead is given up, the picks stay, others may claim', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { page: other } = await open(browser, { email: OTHER });
        const { page } = await lead(browser);
        await picks(page, 1);
        const before = await taken();
        await more(page, 'Stop running official Draft');
        await expect.poll(leader, { timeout: 30_000 }).toBe(null);
        expect(await taken()).toEqual(before);
        await openMore(other);
        await expect(moreItem(other, 'Run official Draft')).toBeVisible();
    });

    test('bad: offline it is not shown as done', { tag: ['@SPECS:saving', '@GUIDE:saving', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { page, uid } = await lead(browser);
        await cutOff(page);
        await more(page, 'Stop running official Draft');
        await expect(control(page)).toContainText('Releasing the lead');
        expect(await leader()).toBe(uid);
        await online(page);
        await expect.poll(leader, { timeout: 60_000 }).toBe(null);
    });

    test('bad: somebody who does not hold it cannot stop it', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { uid } = await lead(browser);
        const { page } = await open(browser, { email: OTHER });
        await openMore(page);
        await expect(moreItem(page, 'Run private Draft')).toBeVisible();
        await expect(moreItem(page, 'Stop running official Draft')).toHaveCount(0);
        expect(await leader()).toBe(uid);
    });
});

test.describe('D8c take the lead from somebody without access', () => {
    test('happy: it moves to whoever takes it, and stays after a reload', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        await goneLead();
        const { page, uid } = await open(browser, { email: OTHER });
        await expect(control(page)).toContainText('Gone Lead no longer has access', { timeout: 30_000 });
        await more(page, 'Take the lead');
        await expect.poll(leader, { timeout: 30_000 }).toBe(uid);
        await reload(page, OTHER);
        await expect(control(page)).toHaveText('You are leading');
    });

    test('bad: not offered while the holder still has access', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { uid } = await lead(browser);
        const { page } = await open(browser, { email: OTHER });
        await expect(control(page)).toContainText('Following');
        await openMore(page);
        await expect(moreItem(page, 'Run private Draft')).toBeVisible();
        await expect(moreItem(page, 'Take the lead')).toHaveCount(0);
        expect(await leader()).toBe(uid);
    });

    test('bad: a viewer is not offered it, even from a removed holder', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        await goneLead();
        const { page } = await open(browser);
        await openMore(page);
        await expect(moreItem(page, 'Run private Draft')).toBeVisible();
        await expect(moreItem(page, 'Take the lead')).toHaveCount(0);
        expect(await leader()).toBe('gone-uid');
    });
});

test.describe('D8d release their lead', () => {
    test('happy: an admin releases it, the picks stay', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { page: leading } = await lead(browser);
        await picks(leading, 1);
        const before = await taken();
        const { page } = await asAdmin(browser);
        await releaseTheirs(page);
        await expect.poll(leader, { timeout: 30_000 }).toBe(null);
        expect(await taken()).toEqual(before);
        await expect(leading.getByText('You are leading')).toHaveCount(0);
    });

    test('bad: cancel leaves the lead where it is', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { uid } = await lead(browser);
        const { page } = await asAdmin(browser);
        await more(page, 'Release their lead');
        await page.locator('.modal-content').getByRole('button', { name: 'Cancel' }).click();
        await page.waitForTimeout(2000);
        expect(await leader()).toBe(uid);
    });

    test('bad: released while the lead is offline, their next pick does not pass for stored', { tag: ['@SPECS:saving', '@GUIDE:saving', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { page: leading } = await lead(browser);
        const { page } = await asAdmin(browser);
        await cutOff(leading);
        await releaseTheirs(page);
        await expect.poll(leader, { timeout: 30_000 }).toBe(null);
        await pick(leading);
        await online(leading);
        await expect(unsaved(leading)).toContainText(/refused|unsaved|could not/i, { timeout: 60_000 });
        expect(await taken()).toEqual([]);
    });
});

const privateDoc = async uid => collection(`authors/${uid}/drafts`);
const signOut = async page => {
    await reloads(page, null, async () => {
        await page.getByRole('button', { name: 'Sign out' }).click();
        /* The app's own write may still be on its way, and then it rightly asks first. */
        await page.locator('.modal-content', { hasText: 'Sign out with unsaved changes?' })
            .getByRole('button', { name: 'Sign out' }).click({ timeout: 5000 }).catch(() => {});
    });
};

test.describe('D9a run a private draft', () => {
    test('happy: it starts from the official one and is kept after a reload', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { page: leading } = await lead(browser);
        const { page } = await open(browser);
        const [first] = await picks(leading, 1);
        await expect(headline(page)).toContainText('#2');
        await more(page, 'Run private Draft');
        await pick(page);
        await expect(headline(page)).toContainText('#3');
        await reload(page);
        await expect(headline(page)).toContainText('#3');
        expect(await taken()).toEqual([`1 ${first}`]);
    });

    test('bad: a private pick never reaches the official draft or another person', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { page: other } = await open(browser);
        const { page } = await open(browser, { email: OTHER });
        await more(page, 'Run private Draft');
        await pick(page);
        await expect(headline(page)).toContainText('#2');
        await page.waitForTimeout(3000);
        await expect(headline(other)).toContainText('#1');
        expect(await taken()).toEqual([]);
        expect((await clock()).currentPick).toBe(1);
        await reload(page, OTHER);
        await expect(headline(page)).toContainText('#2');
    });

    test('bad: signed out it is gone, the next person never sees it, signing in brings it back', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead', '@SPECS:udfa', '@GUIDE:udfa'] }, async ({ browser }) => {
        const { page, uid } = await open(browser, { email: OTHER });
        await more(page, 'Run private Draft');
        await pick(page);
        await expect(headline(page)).toContainText('#2');
        await expect.poll(async () => Object.keys(await privateDoc(uid)).length, { timeout: 30_000 }).toBeGreaterThan(0);

        await signOut(page);
        await expect(headline(page)).toContainText('#1');
        await reloads(page, LEAD, async () => { await signIn(page, LEAD); await page.reload({ waitUntil: 'commit' }); });
        await expect(headline(page)).toContainText('#1');
        await signOut(page);
        await reloads(page, OTHER, async () => { await signIn(page, OTHER); await page.reload({ waitUntil: 'commit' }); });
        await expect(headline(page)).toContainText('#2');
    });
});

/** A viewer with one private pick, back to following a lead who has made none. */
async function ownPick(browser) {
    const { page: leading } = await lead(browser);
    const { page } = await open(browser);
    await more(page, 'Run private Draft');
    await pick(page);
    await expect(headline(page)).toContainText('#2');
    await more(page, 'Follow the official draft');
    await expect(headline(page)).toContainText('#1');
    return { page, leading };
}

test.describe('D9b continue the official draft as private', () => {
    test('happy: the official draft replaces the private one', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { page } = await ownPick(browser);
        await more(page, 'Continue official Draft as private');
        await page.getByRole('button', { name: 'Continue', exact: true }).click();
        await expect(headline(page)).toContainText('#1');
        await reload(page);
        await expect(headline(page)).toContainText('#1');
        await more(page, 'Follow the official draft');
        await more(page, 'Run private Draft');
        await expect(headline(page)).toContainText('#1');
    });

    test('bad: cancel keeps the private picks', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { page } = await ownPick(browser);
        await more(page, 'Continue official Draft as private');
        await page.getByRole('button', { name: 'Cancel' }).click();
        await more(page, 'Run private Draft');
        await expect(headline(page)).toContainText('#2');
    });

    test('bad: somebody with no private draft is not offered it', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { page: leading } = await lead(browser);
        await expect(control(leading)).toHaveText('You are leading');
        const { page } = await open(browser);
        await openMore(page);
        await expect(moreItem(page, 'Run private Draft')).toBeVisible();
        await expect(moreItem(page, 'Continue official Draft as private')).toHaveCount(0);
    });
});

test.describe('D9c follow the official draft', () => {
    test('happy: the lead\x27s picks arrive again and the private draft is kept', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { page, leading } = await ownPick(browser);
        await picks(leading, 2);
        await expect(headline(page)).toContainText('#3');
        await more(page, 'Run private Draft');
        await expect(headline(page)).toContainText('#2');
    });

    test('bad: after a reload it is still following', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { page, leading } = await ownPick(browser);
        await reload(page);
        await picks(leading, 1);
        await expect(headline(page)).toContainText('#2');
        await pick(page);
        await expect(page.getByRole('status')).toContainText('You are following the official draft');
    });

    test('bad: offline, the own draft comes back on switching and nothing is mixed', { tag: ['@SPECS:saving', '@GUIDE:saving', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { page, leading } = await ownPick(browser);
        await cutOff(page);
        await picks(leading, 2);
        await more(page, 'Run private Draft');
        await expect(headline(page)).toContainText('#2');
        await online(page);
        await more(page, 'Follow the official draft');
        await expect(headline(page)).toContainText('#3', { timeout: 60_000 });
    });
});

const editBoard = async page => {
    await more(page, /Edit Board/);
    await page.getByRole('button', { name: /Full Board/ }).click();
};
const entries = async () => JSON.stringify(await collection('boards/b_2026_dan/entries'));

/** Dan, holding the board of that name, on his own draft: only then does this screen edit a board. */
async function asDan(browser) {
    const { page, uid } = await open(browser, { email: 'dan@example.com' });
    await patch('boards/b_2026_dan', { o: uid });
    await more(page, 'Run private Draft');
    await pickBoard(page, 'Dan');
    await openMore(page);
    await expect(moreItem(page, /Edit Board/)).toBeVisible({ timeout: 30_000 });
    await page.keyboard.press('Escape');
    return page;
}

test.describe('D10 edit the board on the draft screen', () => {
    test('happy: a dragged card stays where it was put', { tag: ['@SPECS:player-card', '@GUIDE:player-card', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const page = await asDan(browser);
        await editBoard(page);
        const rows = page.locator('.board-row');
        const card = rows.first().locator('.player-card').first();
        const name = await nameOf(card);
        const beside = await nameOf(rows.nth(3).locator('.player-card').first());
        const entry = async who => {
            const [id] = Object.entries(await collection('players')).find(([, p]) => p.n === who);
            const { r, i } = (await collection('boards/b_2026_dan/entries'))[id];
            return { r, i };
        };
        const there = await entry(beside);
        expect(await entry(name)).not.toEqual(there);
        await dragTo(page, card, rows.nth(3).locator('.slot-cell').first());
        await expect.poll(() => entry(name), { timeout: 30_000 }).toEqual(there);
        await reload(page, 'dan@example.com');
        await expect(rows.filter({ hasText: beside }).first()).toContainText(name);
        expect(await entry(name)).toEqual(there);
    });

    test('bad: without "Edit Board" a drag moves nobody', { tag: ['@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const page = await asDan(browser);
        const before = await entries();
        await page.getByRole('button', { name: /Full Board/ }).click();
        await dragTo(page, page.locator('.board-row .player-card').first(),
            page.locator('.board-row').nth(3).locator('.slot-cell').first());
        await page.waitForTimeout(3000);
        expect(await entries()).toBe(before);
    });

    test('bad: somebody else\x27s board is not offered for editing', { tag: ['@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await open(browser);
        await more(page, 'Run private Draft');
        await pickBoard(page, 'Dan');
        await openMore(page);
        await expect(moreItem(page, 'Export Picks')).toBeVisible();
        await expect(moreItem(page, /Edit Board/)).toHaveCount(0);
    });
});

test.describe('D11 side panels, full board, card', () => {
    test('happy: full board hides the panels and comes back', { tag: ['@SPECS:player-card', '@GUIDE:player-card', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page } = await open(browser);
        await expect(page.locator('.left-panel')).toBeVisible();
        await page.getByRole('button', { name: /Full Board/ }).click();
        await expect(page.locator('.left-panel')).toHaveCount(0);
        await reload(page);
        await expect(page.locator('.board-row').first()).toBeVisible();
        await expect(page.locator('.left-panel')).toHaveCount(0);
        await page.getByRole('button', { name: /Exit Full Board/ }).click();
        await expect(page.locator('.left-panel')).toBeVisible();
    });

    /** A phone, with the rankings panel open over the board. */
    async function phonePanel(browser) {
        const { page } = await open(browser);
        await page.setViewportSize({ width: 390, height: 800 });
        await page.getByRole('button', { name: 'Toggle Rankings' }).click();
        await expect(page.locator('.left-sidebar-wrapper.mobile-open')).toBeVisible();
        return page;
    }

    test('bad: on a phone, the tabs still work with a side panel open', { tag: ['@SPECS:player-card', '@GUIDE:player-card', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const page = await phonePanel(browser);
        await page.getByRole('button', { name: /Scouting/ }).click();
        await expect(page.locator('.sg-row').first()).toBeVisible();
        await page.getByRole('button', { name: /Draft Board/ }).click();
        await page.getByRole('button', { name: 'Toggle Picks' }).click();
        await expect(page.locator('.right-sidebar-wrapper.mobile-open')).toBeVisible();
    });

    test('bad: on a phone, a card opened from a side panel lies over it and closes', { tag: ['@SPECS:player-card', '@GUIDE:player-card', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const page = await phonePanel(browser);
        await available(page).first().click({ button: 'right' });
        await expect(page.locator('.scouting-modal-box')).toBeVisible();
        await page.locator('.modal-overlay').click({ position: { x: 5, y: 5 } });
        await expect(page.locator('.scouting-modal-box')).toHaveCount(0);
        await page.getByRole('button', { name: 'Toggle Rankings' }).click();
        await expect(page.locator('.left-sidebar-wrapper.mobile-open')).toHaveCount(0);
    });
});

const resetDraft = async page => {
    await more(page, 'Reset Draft');
    await page.getByLabel('Back up first').uncheck();
};

test.describe('D12 reset the draft', () => {
    test('happy: it says how many, clears them for everybody and leaves signings', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:udfa', '@GUIDE:udfa', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
        const { page: viewer } = await open(browser);
        const { page } = await lead(browser);
        await picks(page, 2);
        const name = await nameOf(available(page).nth(3));
        const [id, p] = Object.entries(await collection('players')).find(([, p]) => p.n === name);
        await put(`players/${id}`, { ...p, y: 2026, u: true });
        await expect.poll(signed).toEqual([name]);
        await resetDraft(page);
        await expect(page.locator('.reset-dialog')).toContainText(/clears 2 picks/);
        await page.getByRole('button', { name: 'Reset', exact: true }).click();
        await stored([]);
        expect(await signed()).toEqual([name]);
        await expect(headline(viewer)).toContainText('#1');
        await reload(page, LEAD);
        await expect(headline(page)).toContainText('#1');
    });

    test('bad: cancel keeps every pick', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await picks(page, 2);
        await expect.poll(async () => (await clock()).currentPick, { timeout: 30_000 }).toBe(3);
        const before = await taken();
        await more(page, 'Reset Draft');
        await page.locator('.reset-dialog').getByRole('button', { name: 'Cancel' }).click();
        await page.waitForTimeout(2000);
        expect(await taken()).toEqual(before);
        expect((await clock()).currentPick).toBe(3);
    });

    /* records.js serverThere: "so that nothing destructive is left waiting to be sent". */
    test('bad: offline it is refused, says so, and nothing is cleared later', { tag: ['@SPECS:saving', '@GUIDE:saving', '@SPECS:draft', '@GUIDE:draft', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await picks(page, 2);
        const before = await taken();
        await cutOff(page);
        await resetDraft(page);
        await page.getByRole('button', { name: 'Reset', exact: true }).click();
        await expect(page.locator('.reset-dialog').getByRole('alert'))
            .toContainText('Nothing was changed', { timeout: 90_000 });
        await online(page);
        await page.waitForTimeout(5000);
        expect(await taken()).toEqual(before);
        await expect(headline(page)).toContainText('#3');
    });
});

test.describe('Draft, connection and two pages', () => {
    const numbered = names => names.map((name, i) => `${i + 1} ${name}`);
    /** A pick made offline, then the page fetched again while the database is still away. */
    async function offlineThenReload(browser, earlier = 0) {
        const { page } = await lead(browser);
        const names = await picks(page, earlier);
        await cutOff(page);
        names.push(await nameOf(available(page).nth(1)));
        await pick(page);
        await expect(headline(page)).toContainText(`#${earlier + 2}`);
        await expect(unsaved(page)).toBeVisible();
        expect(await taken()).toHaveLength(earlier);
        await page.context().setOffline(false);
        await page.reload({ waitUntil: 'commit' });
        await expect(unsaved(page)).toContainText('unsaved', { timeout: 60_000 });
        expect(await taken()).toHaveLength(earlier);
        // The connection returns, with the browser saying so.
        await page.unroute(DB);
        await page.context().setOffline(true);
        await page.context().setOffline(false);
        return { page, names };
    }

    test('the waiting pick is sent once the database can be reached again, without a click', { tag: ['@SPECS:saving', '@GUIDE:saving', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { names } = await offlineThenReload(browser);
        await expect.poll(taken, { timeout: 90_000 }).toEqual(numbered(names));
    });

    test('after "Retry" and a reload every pick is there, none overwritten', { tag: ['@SPECS:saving', '@GUIDE:saving', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
        const { page, names } = await offlineThenReload(browser, 3);
        await page.getByRole('button', { name: /^retry$/i }).click();
        await stored(numbered(names));
        await reload(page, LEAD);
        await expect(headline(page)).toContainText('#5', { timeout: 60_000 });
        await stored(numbered(names));
        expect((await clock()).currentPick).toBe(5);
    });

    test('two pages of one lead: both picks are kept', { tag: ['@SPECS:saving', '@GUIDE:saving', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
        const { page: a } = await lead(browser);
        const { page: b } = await open(browser, { email: LEAD });
        await expect(control(b)).toHaveText('You are leading');
        const [first] = await picks(a, 1);
        await expect(headline(b)).toContainText('#2');
        const second = await nameOf(available(b).nth(1));
        await pick(b);
        await stored([`1 ${first}`, `2 ${second}`]);
        await expect(headline(a)).toContainText('#3');
    });
});

/** Nothing on this draft screen may change it any more. */
async function closed(page) {
    const before = await taken();
    const at = (await clock()).currentPick;
    await expect(undo(page)).toBeDisabled();
    await expect(page.getByRole('button', { name: /^Swap the player/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '+ Draft Unranked Player' })).toBeDisabled();
    await openMore(page);
    await expect(moreItem(page, 'Export Picks')).toBeVisible();
    for (const name of ['Load Picks', 'Reset Draft', 'Update Our Picks', /Edit Board/]) {
        await expect(moreItem(page, name)).toHaveCount(0);
    }
    await page.keyboard.press('Escape');
    await available(page).nth(1).click();
    await page.waitForTimeout(3000);
    expect(await taken()).toEqual(before);
    expect((await clock()).currentPick).toBe(at);
}

test.describe('Draft, an old season', () => {
    test('a season one has moved on from cannot be changed', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        test.setTimeout(240_000);
        const { page } = await lead(browser);
        await picks(page, 1);
        await rollOver(page, LEAD, 2031);
        await openSeasons(page);
        await reloads(page, LEAD, () => page.locator('.season-row', { hasText: '2026' }).locator('.season-open').first().click());
        // Choosing a season sometimes does not take (the next test). Fetched again until it
        // has, so that this one is about what can be changed.
        await expect(async () => {
            if (!(await headline(page).innerText()).includes('#2')) await reload(page, LEAD);
            await expect(headline(page)).toContainText('#2', { timeout: 5000 });
        }).toPass({ timeout: 120_000 });
        await closed(page);
    });

    const WRITES = /(Write|commit)/i;
    /** The database takes a write a moment longer; reads are as quick as ever. */
    const slowWrites = page => page.route(WRITES, async (route) => {
        await new Promise(r => setTimeout(r, 1500));
        await route.continue().catch(() => {});
    });
    const chooseOld = page => reloads(page, LEAD, () => page.locator('.season-row', { hasText: '2026' })
        .locator('.season-open').first().click());
    async function movedOn(browser) {
        const { page } = await lead(browser);
        await picks(page, 1);
        await rollOver(page, LEAD, 2031);
        // Everything of the roll over is written before anything is held back.
        await page.waitForTimeout(3000);
        return page;
    }

    test('choosing a season one has moved on from opens it, though the write is slow', { tag: ['@SPECS:saving', '@GUIDE:saving', '@SPECS:draft', '@GUIDE:draft', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        test.setTimeout(240_000);
        const page = await movedOn(browser);
        await openSeasons(page);
        await slowWrites(page);
        await chooseOld(page);
        await page.waitForTimeout(5000);
        await expect(page.locator('.season-banner')).toContainText('2026 is here to look at', { timeout: 15_000 });
        await expect(headline(page)).toContainText('#2');
    });

    test('"Back to" the season worked in goes there, though the write is slow', { tag: ['@SPECS:saving', '@GUIDE:saving', '@SPECS:draft', '@GUIDE:draft', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        test.setTimeout(240_000);
        const page = await movedOn(browser);
        await openSeasons(page);
        await chooseOld(page);
        const banner = page.locator('.season-banner', { hasText: 'is here to look at' });
        await expect(async () => {
            if (!await banner.count()) await reload(page, LEAD);
            await expect(banner).toBeVisible({ timeout: 5000 });
        }).toPass({ timeout: 120_000 });
        await page.waitForTimeout(3000);
        await slowWrites(page);
        await reloads(page, LEAD, () => page.getByRole('button', { name: 'Back to 2031' }).click());
        await page.waitForTimeout(5000);
        await expect(banner).toHaveCount(0);
        await expect(headline(page)).toContainText('#1');
    });

    test('once the show moves on, the lead cannot change the old draft', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
        const { page } = await lead(browser);
        await picks(page, 1);
        await put('seasons/s_2027', { y: 2027, t: 'open' });
        await put('settings/show', { s: 's_2027' });
        await reload(page, LEAD);
        await expect(headline(page)).toContainText('#2');
        await closed(page);
    });
});

/* The review of a picks file: leaving one of its lines out. */
test.describe('D6b leave a line of a picks file out', () => {
    const TWO = ['name,position,overall,team', 'Golive Keeper,QB,1,KC', 'Golive Leaver,WR,2,KC'].join('\n');
    const out = page => review(page).getByRole('button', { name: 'Leave this line out' });
    const asked = async browser => {
        const { page } = await lead(browser);
        await load(page, TWO);
        await expect(out(page)).toHaveCount(2);
        return page;
    };
    const tags = { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:draft', '@GUIDE:draft'] };
    test('happy: the other line is imported, the one left out is not', tags, async ({ browser }) => {
        const page = await asked(browser);
        await out(page).nth(1).click();
        await review(page).getByRole('button', { name: 'Import', exact: true }).click();
        await stored(['1 Golive Keeper']);
        expect(await players('Golive Leaver')).toEqual([]);
    });
    test('bad: with every line left out nothing can be imported', tags, async ({ browser }) => {
        const page = await asked(browser);
        await out(page).first().click();
        await out(page).first().click();
        await expect(review(page).getByRole('button', { name: 'Import', exact: true })).toBeDisabled();
        expect(await taken()).toEqual([]);
    });
    test('bad: a click beside the review writes nothing', tags, async ({ browser }) => {
        const page = await asked(browser);
        await page.mouse.click(5, 700);
        await expect(out(page)).toHaveCount(0);
        await page.waitForTimeout(3000);
        expect(await taken()).toEqual([]);
        expect(await players('Golive Keeper')).toEqual([]);
    });
    test('bad: left out and then Cancel writes nothing', tags, async ({ browser }) => {
        const page = await asked(browser);
        await out(page).first().click();
        await review(page).getByRole('button', { name: 'Cancel' }).click();
        await page.waitForTimeout(3000);
        expect(await taken()).toEqual([]);
        expect(await players('Golive Keeper')).toEqual([]);
    });
});
