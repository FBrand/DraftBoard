/** Batch 1, Draft: rows D1 to D12 of tests/golive/INVENTORY.md. Desktop, shared build. */
import { readFileSync } from 'node:fs';
import { collection, doc, patch, put, putAll } from '../../shared/emulator.mjs';
import { test, expect, open, pick, loaded } from '../../shared/harness';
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
    test('happy: the lead\x27s click takes the player, for a follower too and after a reload', async ({ browser }) => {
        const { page: viewer } = await open(browser);
        const { page } = await lead(browser);
        const [name] = await picks(page, 1);
        await expect(headline(viewer)).toContainText('#2');
        await reload(page, LEAD);
        await expect(headline(page)).toContainText('#2');
        await expect(available(page).filter({ hasText: name })).toHaveCount(0);
    });

    test('bad: a follower\x27s click takes nobody and says why', async ({ browser }) => {
        const { page: leading } = await lead(browser);
        await expect(leading.locator('.lead-control')).toHaveText('You are leading');
        const { page } = await open(browser);
        await pick(page);
        await expect(page.getByRole('status')).toContainText('You are following the official draft');
        await expect(headline(page)).toContainText('#1');
        expect(await taken()).toEqual([]);
    });

    test('bad: a double click takes one player, not the one below him too', async ({ browser }) => {
        const { page } = await lead(browser);
        const name = await nameOf(available(page).nth(1));
        await available(page).nth(1).dblclick();
        await expect(headline(page)).toContainText('#2');
        await page.waitForTimeout(2000);
        await stored([`1 ${name}`]);
        expect((await clock()).currentPick).toBe(2);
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
    test('happy: somebody new is recorded once, with the pick', async ({ browser }) => {
        const { page } = await lead(browser);
        await unranked(page, 'Golive Unknown');
        await submitDraft(page).click();
        await stored(['1 Golive Unknown']);
        expect(await players('Golive Unknown')).toHaveLength(1);
        await reload(page, LEAD);
        await expect(headline(page)).toContainText('#2');
    });

    test('bad: without a name or a position nothing can be drafted', async ({ browser }) => {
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

    test('bad: the name of somebody already picked does not take him twice', async ({ browser }) => {
        const { page } = await lead(browser);
        const [name] = await picks(page, 1);
        await unranked(page, name);
        await expect(page.locator('.modal-content .review')).toContainText(/perfect match|Pick the player/);
        const button = submitDraft(page);
        if (await button.isEnabled()) await button.click();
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
    test('happy: the number stays, the player changes', async ({ browser }) => {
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

    test('bad: cancel changes nothing', async ({ browser }) => {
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

    test('bad: a player who already has a pick cannot be swapped in', async ({ browser }) => {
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
    test('happy: the latest pick comes back, again and again, and stays back', async ({ browser }) => {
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

    test('bad: with nothing to take back it does nothing', async ({ browser }) => {
        const { page } = await lead(browser);
        await undo(page).click();
        await page.waitForTimeout(2000);
        await expect(headline(page)).toContainText('#1');
        expect((await clock()).currentPick).toBe(1);
        expect(await taken()).toEqual([]);
    });

    test('bad: a follower cannot take back the lead\x27s pick', async ({ browser }) => {
        const { page: leading } = await lead(browser);
        const { page } = await open(browser);
        const [first] = await picks(leading, 1);
        await expect(headline(page)).toContainText('#2');
        if (await undo(page).isEnabled()) await undo(page).click();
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
    test('happy: the list is stored and shown, after a reload too', async ({ browser }) => {
        const { page } = await lead(browser);
        await updatePicks(page, '4, 40');
        await page.getByRole('button', { name: 'Save Changes' }).click();
        await expect(ours(page)).toHaveText(['#4', '#40']);
        await expect.poll(async () => (await clock()).ourPicksLeft).toEqual([4, 40]);
        await reload(page, LEAD);
        await expect(ours(page)).toHaveText(['#4', '#40']);
    });

    test('bad: cancel keeps the old list', async ({ browser }) => {
        const { page } = await lead(browser);
        await updatePicks(page, '4, 40');
        await page.locator('.modal-content').getByRole('button', { name: 'Cancel' }).click();
        await expect(ours(page)).toHaveText(['#9', '#29']);
        expect((await clock()).ourPicksLeft).toEqual(PICKS);
    });

    /* USER_GUIDE: "changes which pick numbers are your team's". Words, zero, a
     * repeat and a number past the draft are no pick numbers. */
    test('bad: only pick numbers that can exist are kept, each once', async ({ browser }) => {
        const { page } = await lead(browser);
        await updatePicks(page, 'abc, 0, -3, 12, 12, 9999');
        await page.getByRole('button', { name: 'Save Changes' }).click();
        await expect.poll(async () => (await clock()).ourPicksLeft).not.toEqual(PICKS);
        expect((await clock()).ourPicksLeft).toEqual([12]);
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
    test('happy: what was exported comes back after an undo', async ({ browser }) => {
        const { page } = await lead(browser);
        await picks(page, 2);
        const before = await taken();
        const saved = await exportPicks(page);
        await undo(page).click();
        await undo(page).click();
        await stored([]);
        await load(page, saved);
        await review(page).getByRole('button', { name: 'Import', exact: true }).click();
        await stored(before);
        await expect(headline(page)).toContainText('#3');
    });

    /* SPEC §7: an import is a proposal. A file that is not a picks file is read
     * as one without headings and offered, so what matters is that nothing is written. */
    test('bad: a file that is not a picks file writes nothing by itself', async ({ browser }) => {
        const { page } = await lead(browser);
        await picks(page, 1);
        const before = await taken();
        await load(page, '<html><body>not a csv</body></html>');
        await expect(review(page)).toContainText('Load these picks?');
        console.log('OFFERED', await review(page).locator('input').first().inputValue());
        await page.waitForTimeout(3000);
        expect(await taken()).toEqual(before);
        expect(await clock()).toMatchObject({ currentPick: 2, ourPicksLeft: PICKS });
        await review(page).getByRole('button', { name: 'Cancel' }).click();
        await expect(review(page)).toHaveCount(0);
    });

    test('bad: cancelling the review changes nothing', async ({ browser }) => {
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

test.describe('D7 export the board as an image', () => {
    test('happy: a picture at least as wide as the board comes down', async ({ browser }) => {
        const { page } = await lead(browser);
        const size = await image(page);
        expect(size.width).toBeGreaterThan(1000);
        expect(size.height).toBeGreaterThan(500);
    });

    test('bad: a draft with nobody picked still exports', async ({ browser }) => {
        const { page } = await open(browser);
        expect(await taken()).toEqual([]);
        expect((await image(page)).width).toBeGreaterThan(1000);
    });

    test('bad: scrolled down and across, the image is the whole board still', async ({ browser }) => {
        const { page } = await lead(browser);
        const whole = await image(page);
        await page.setViewportSize({ width: 800, height: 500 });
        await page.locator('.board-row').last().scrollIntoViewIfNeeded();
        const scrolled = await image(page);
        expect(scrolled.height).toBeGreaterThanOrEqual(whole.height * 0.95);
    });
});

test.describe('D8 the lead', () => {
    const leader = async () => (await doc(`draft_state/${await season()}`)).o ?? null;

    test('happy: run, stop and run again, seen by a second expert', async ({ browser }) => {
        const { page: other } = await open(browser, { email: OTHER });
        const { page, uid } = await lead(browser);
        await expect.poll(leader).toBe(uid);
        await expect(other.locator('.lead-control')).toContainText('Following');
        await more(page, 'Stop running official Draft');
        await expect.poll(leader, { timeout: 30_000 }).toBe(null);
        await openMore(other);
        await expect(moreItem(other, 'Run official Draft')).toBeVisible();
    });

    test('bad: while one leads, another is offered no way to take it', async ({ browser }) => {
        const { uid } = await lead(browser);
        const { page } = await open(browser, { email: OTHER });
        await expect(page.locator('.lead-control')).toContainText('Following');
        await openMore(page);
        await expect(moreItem(page, 'Run private Draft')).toBeVisible();
        await expect(moreItem(page, 'Run official Draft')).toHaveCount(0);
        await expect(moreItem(page, 'Take the lead')).toHaveCount(0);
        await expect(moreItem(page, 'Release their lead')).toHaveCount(0);
        expect(await leader()).toBe(uid);
    });

    test('bad: a viewer is offered neither to lead nor to release', async ({ browser }) => {
        const { page } = await open(browser);
        await openMore(page);
        await expect(moreItem(page, 'Run private Draft')).toBeVisible();
        for (const name of ['Run official Draft', 'Stop running official Draft', 'Release their lead']) {
            await expect(moreItem(page, name)).toHaveCount(0);
        }
    });
});

test.describe('D9 private draft', () => {
    test('happy: run private, continue the official as private, follow again', async ({ browser }) => {
        const { page: leading } = await lead(browser);
        const { page } = await open(browser);
        const [first] = await picks(leading, 1);
        await expect(headline(page)).toContainText('#2');
        await more(page, 'Run private Draft');
        await pick(page);
        await expect(headline(page)).toContainText('#3');
        await reload(page);
        await expect(headline(page)).toContainText('#3');
        await more(page, 'Follow the official draft');
        await expect(headline(page)).toContainText('#2');
        await more(page, 'Continue official Draft as private');
        await page.getByRole('button', { name: 'Continue', exact: true }).click();
        await expect(headline(page)).toContainText('#2');
        expect(await taken()).toEqual([`1 ${first}`]);
    });

    test('bad: cancelling "continue" keeps the private picks', async ({ browser }) => {
        const { page: leading } = await lead(browser);
        await expect(leading.locator('.lead-control')).toHaveText('You are leading');
        const { page } = await open(browser);
        await more(page, 'Run private Draft');
        await pick(page);
        await expect(headline(page)).toContainText('#2');
        await more(page, 'Follow the official draft');
        await expect(headline(page)).toContainText('#1');
        await more(page, 'Continue official Draft as private');
        await page.getByRole('button', { name: 'Cancel' }).click();
        await more(page, 'Run private Draft');
        await expect(headline(page)).toContainText('#2');
    });

    test('bad: a private pick never reaches the official draft or another person', async ({ browser }) => {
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
    test('happy: a dragged card stays where it was put', async ({ browser }) => {
        const page = await asDan(browser);
        const before = await entries();
        await editBoard(page);
        const card = page.locator('.board-row .player-card').first();
        const name = await nameOf(card);
        await dragTo(page, card, page.locator('.board-row').nth(3).locator('.slot-cell').first());
        await expect.poll(entries, { timeout: 30_000 }).not.toBe(before);
        const after = await entries();
        await reload(page, 'dan@example.com');
        await expect(page.locator('.board-row .player-card', { hasText: name }).first()).toBeVisible();
        expect(await entries()).toBe(after);
    });

    test('bad: without "Edit Board" a drag moves nobody', async ({ browser }) => {
        const page = await asDan(browser);
        const before = await entries();
        await page.getByRole('button', { name: /Full Board/ }).click();
        await dragTo(page, page.locator('.board-row .player-card').first(),
            page.locator('.board-row').nth(3).locator('.slot-cell').first());
        await page.waitForTimeout(3000);
        expect(await entries()).toBe(before);
    });

    test('bad: somebody else\x27s board is not offered for editing', async ({ browser }) => {
        const { page } = await open(browser);
        await more(page, 'Run private Draft');
        await pickBoard(page, 'Dan');
        await openMore(page);
        await expect(moreItem(page, 'Export Picks')).toBeVisible();
        await expect(moreItem(page, /Edit Board/)).toHaveCount(0);
    });
});

test.describe('D11 side panels, full board, card', () => {
    test('happy: full board hides the panels and comes back', async ({ browser }) => {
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

    test('bad: on a phone, the tabs still work with a side panel open', async ({ browser }) => {
        const page = await phonePanel(browser);
        await page.getByRole('button', { name: /Scouting/ }).click();
        await expect(page.locator('.sg-row').first()).toBeVisible();
        await page.getByRole('button', { name: /Draft Board/ }).click();
        await page.getByRole('button', { name: 'Toggle Picks' }).click();
        await expect(page.locator('.right-sidebar-wrapper.mobile-open')).toBeVisible();
    });

    test('bad: on a phone, a card opened from a side panel lies over it and closes', async ({ browser }) => {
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
    test('happy: it says how many, and clears them for everybody', async ({ browser }) => {
        const { page: viewer } = await open(browser);
        const { page } = await lead(browser);
        await picks(page, 2);
        await resetDraft(page);
        await expect(page.locator('.reset-dialog')).toContainText(/clears 2 picks/);
        await page.getByRole('button', { name: 'Reset', exact: true }).click();
        await stored([]);
        await expect(headline(viewer)).toContainText('#1');
        await reload(page, LEAD);
        await expect(headline(page)).toContainText('#1');
    });

    test('bad: cancel keeps every pick', async ({ browser }) => {
        const { page } = await lead(browser);
        await picks(page, 2);
        const before = await taken();
        await more(page, 'Reset Draft');
        await page.locator('.reset-dialog').getByRole('button', { name: 'Cancel' }).click();
        await page.waitForTimeout(2000);
        expect(await taken()).toEqual(before);
        expect((await clock()).currentPick).toBe(3);
    });

    test('bad: signings stay', async ({ browser }) => {
        const { page } = await lead(browser);
        await picks(page, 1);
        const name = await nameOf(available(page).nth(3));
        const [id, p] = Object.entries(await collection('players')).find(([, p]) => p.n === name);
        await put(`players/${id}`, { ...p, y: 2026, u: true });
        await expect.poll(signed).toEqual([p.n]);
        await resetDraft(page);
        await page.getByRole('button', { name: 'Reset', exact: true }).click();
        await stored([]);
        expect(await signed()).toEqual([p.n]);
    });
});
