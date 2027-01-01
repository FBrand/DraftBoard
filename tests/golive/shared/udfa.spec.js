/** The UDFA screen: rows U1 to U4 of tests/golive/INVENTORY.md. The draft is over; the lead signs. */
import { readFileSync } from 'node:fs';
import { collection, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';
import { more, openMore, moreItem } from '../../support/header';

/* Each of these takes up to 75 s alone, and more than the usual limit late in a long run. */
test.describe.configure({ timeout: 300_000 });

const LEAD = 'lead@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const board = page => page.locator('.board-row .player-card:not(.drafted)');
const panel = page => page.locator('.udfa-signed-card');
const undo = page => page.getByRole('button', { name: 'Undo', exact: true });
const players = async () => Object.values(await collection('players')).filter(p => p.y === 2026);
const signed = async () => (await players()).filter(p => p.u === true).map(p => `${p.n} ${p.t ?? '-'}`).sort();
const picked = async () => (await players()).filter(p => p.k != null).map(p => `${p.k} ${p.n}`).sort();

/** The lead on the UDFA screen; `pick` is where the draft stands. Two players hold picks 1 and 2. */
async function lead(browser, pick = 258) {
    const s = await season();
    await put('settings/show', { s });
    const all = Object.entries(await collection('players')).filter(([, p]) => p.y === 2026);
    for (const [id, p] of all) await put(`players/${id}`, Object.fromEntries(Object.entries(p).filter(([k]) => !['k', 't', 'u', 'd'].includes(k))));
    for (const [n, [id, p]] of all.slice(0, 2).entries()) {
        const bare = Object.fromEntries(Object.entries(p).filter(([k]) => !['k', 't', 'u', 'd'].includes(k)));
        await put(`players/${id}`, { ...bare, k: n + 1, d: 1 });
    }
    await put(`draft_state/${s}`, { value: { currentPick: pick, ourPicksLeft: [] } });
    const { page } = await open(browser, { email: LEAD });
    await page.setViewportSize({ width: 1800, height: 1400 });
    await more(page, 'Run official Draft');
    await expect(page.locator('.lead-control')).toHaveText('You are leading', { timeout: 30_000 });
    await go(page);
    return page;
}
async function go(page) {
    await page.goto('/?view=udfa');
    await loaded(page, LEAD);
    await expect(board(page).first()).toBeVisible({ timeout: 45_000 });
    await page.waitForTimeout(3000);
}
async function sign(page, button = 'Sign UDFA', n = 0) {
    const card = board(page).nth(n);
    const name = (await card.locator('.player-name').first().innerText()).trim();
    await card.click();
    await page.getByRole('button', { name: button }).click();
    await page.waitForTimeout(3000);
    return name;
}

for (const button of ['Sign UDFA', 'Sign · No Team', 'Minicamp Invite']) {
    test(`U1 happy: ${button} is stored and still there after a reload, the picks untouched`, { tag: ['@SPECS:udfa', '@GUIDE:udfa', '@SPECS:settings', '@GUIDE:settings'] }, async ({ browser }) => {
        const page = await lead(browser);
        const picks = await picked();
        const record = async name => (await players()).find(p => p.n === name);
        const name = (await board(page).first().locator('.player-name').first().innerText()).trim();
        const was = await record(name);
        await sign(page, button);
        const now = await record(name);
        expect(now).not.toEqual(was);
        await go(page);
        expect(await record(name)).toEqual(now);
        expect(await picked()).toEqual(picks);
        await expect(board(page).filter({ hasText: name })).toHaveCount(0);
    });
}
test('U1 bad: before the draft is over a click signs nobody', { tag: ['@SPECS:udfa', '@GUIDE:udfa'] }, async ({ browser }) => {
    const page = await lead(browser, 200);
    await board(page).first().click();
    await page.waitForTimeout(2000);
    await expect(page.getByRole('button', { name: 'Sign UDFA' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '+ Sign Unranked Player' })).toBeDisabled();
    expect(await signed()).toEqual([]);
});
test('U1 bad: closing the window signs nobody', { tag: ['@SPECS:udfa', '@GUIDE:udfa'] }, async ({ browser }) => {
    const page = await lead(browser);
    await board(page).first().click();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(3000);
    expect(await signed()).toEqual([]);
});
test('U1 bad: two clicks on Sign UDFA sign one player', { tag: ['@SPECS:udfa', '@GUIDE:udfa'] }, async ({ browser }) => {
    const page = await lead(browser);
    await board(page).first().click();
    await page.getByRole('button', { name: 'Sign UDFA' }).dblclick();
    await page.waitForTimeout(4000);
    expect((await signed()).length).toBe(1);
});

test('U2 happy: Undo takes the signing back', { tag: ['@SPECS:udfa', '@GUIDE:udfa', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
    const page = await lead(browser);
    const name = await sign(page);
    expect((await signed()).length).toBe(1);
    await undo(page).click();
    await expect.poll(signed, { timeout: 30_000 }).toEqual([]);
    await expect(board(page).filter({ hasText: name })).toHaveCount(1);
});
test('U2 bad: with nothing signed here, Undo takes no pick back', { tag: ['@SPECS:udfa', '@GUIDE:udfa', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
    const page = await lead(browser);
    const picks = await picked();
    if (await undo(page).isEnabled()) await undo(page).click();
    await page.waitForTimeout(4000);
    expect(await picked()).toEqual(picks);
});

async function exported(page) {
    const download = page.waitForEvent('download');
    await more(page, 'Export Signed UDFAs');
    return readFileSync(await (await download).path(), 'utf8');
}
async function importing(page, text) {
    await openMore(page);
    const chooser = page.waitForEvent('filechooser');
    await moreItem(page, 'Import Signed UDFAs').click();
    await (await chooser).setFiles({ name: 'u.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });
    await page.waitForTimeout(3000);
}
const confirm = page => page.locator('.modal-content.add-prospects').getByRole('button', { name: /^Import/ });
async function reset(page, answer) {
    await more(page, 'Reset UDFA Signings');
    const back = page.getByLabel('Back up first');
    if (answer === 'Reset' && await back.count()) await back.uncheck();
    await page.getByRole('button', { name: answer, exact: true }).click();
    await page.waitForTimeout(5000);
}

test('U3 happy: exported, reset and imported again, the same players are signed', { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:udfa', '@GUIDE:udfa', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
    const page = await lead(browser);
    await sign(page);
    await sign(page);
    const was = await signed();
    const text = await exported(page);
    await reset(page, 'Reset');
    expect(await signed()).toEqual([]);
    await importing(page, text);
    await confirm(page).click();
    await expect.poll(signed, { timeout: 30_000 }).toEqual(was);
});
test('U3 bad: the same file imported twice signs nobody twice', { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:udfa', '@GUIDE:udfa'] }, async ({ browser }) => {
    const page = await lead(browser);
    await sign(page);
    const was = await signed();
    const text = await exported(page);
    await importing(page, text);
    if (await confirm(page).count() && await confirm(page).isEnabled()) await confirm(page).click();
    await page.waitForTimeout(4000);
    expect(await signed()).toEqual(was);
    await expect(panel(page)).toHaveCount(1);
});
for (const [what, text] of [['empty', ''], ['without a name column', 'a,b\n1,2\n'], ['not a list', '{"a":1}']]) {
    test(`U3 bad: a file that is ${what} signs nobody`, { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:udfa', '@GUIDE:udfa'] }, async ({ browser }) => {
        const page = await lead(browser);
        const count = (await players()).length;
        await importing(page, text);
        if (await confirm(page).count() && await confirm(page).isEnabled()) await confirm(page).click();
        await page.waitForTimeout(4000);
        expect(await signed()).toEqual([]);
        expect((await players()).length).toBe(count);
    });
}

test('U4 happy: reset clears every signing and leaves the picks', { tag: ['@SPECS:udfa', '@GUIDE:udfa', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
    const page = await lead(browser);
    const picks = await picked();
    await sign(page);
    await reset(page, 'Reset');
    expect(await signed()).toEqual([]);
    expect(await picked()).toEqual(picks);
    await expect(panel(page)).toHaveCount(0);
});
test('U4 bad: Cancel keeps the signings', { tag: ['@SPECS:udfa', '@GUIDE:udfa', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
    const page = await lead(browser);
    await sign(page);
    const was = await signed();
    await reset(page, 'Cancel');
    expect(await signed()).toEqual(was);
});

test('U2 bad: another expert\x27s page does not take the signing back with its Undo', { tag: ['@SPECS:udfa', '@GUIDE:udfa', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
    const page = await lead(browser);
    await sign(page);
    const was = await signed();
    const other = await open(browser, { view: 'udfa', email: 'second@example.com' });
    await other.page.waitForTimeout(6000);
    if (await undo(other.page).count() && await undo(other.page).isEnabled()) await undo(other.page).click();
    await other.page.waitForTimeout(5000);
    expect(await signed()).toEqual(was);
});
test('U4 bad: a visitor\x27s page offers no reset that reaches the signings', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:udfa', '@GUIDE:udfa', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
    const page = await lead(browser);
    await sign(page);
    const was = await signed();
    const visitor = await open(browser, { view: 'udfa' });
    await visitor.page.waitForTimeout(6000);
    await openMore(visitor.page);
    const item = moreItem(visitor.page, /Reset.*(UDFA|Signing)/i);
    if (await item.count()) {
        await item.first().click();
        const yes = visitor.page.locator('.modal-content').getByRole('button', { name: /^(Reset|Yes|Clear)/ });
        if (await yes.count()) await yes.first().click();
    }
    await visitor.page.waitForTimeout(5000);
    expect(await signed()).toEqual(was);
});

/* "+ Sign Unranked Player" and, for each of the window's three buttons, what it must not do. */
const form = page => page.locator('.modal-content');
const unranked = async (page, name = 'Golive Unranked') => {
    await page.getByRole('button', { name: '+ Sign Unranked Player' }).click();
    await form(page).getByLabel('Player Name').fill(name);
    await form(page).getByLabel('Position', { exact: true }).fill('QB');
};
const golive = async () => (await players()).filter(p => p.n === 'Golive Unranked');

for (const button of ['Sign UDFA', 'Sign · No Team', 'Minicamp Invite']) {
    test(`U5 happy: an unranked player through ${button} is recorded once`, { tag: ['@SPECS:udfa', '@GUIDE:udfa', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const page = await lead(browser);
        await unranked(page);
        await form(page).getByRole('button', { name: button }).click();
        await expect(form(page)).toHaveCount(0);
        await expect.poll(async () => (await golive()).length, { timeout: 30_000 }).toBe(1);
        await go(page);
        expect(await golive()).toHaveLength(1);
    });
}
test('U5 bad: without a name none of the three buttons can be pressed', { tag: ['@SPECS:udfa', '@GUIDE:udfa', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
    const page = await lead(browser);
    await unranked(page, '   ');
    for (const button of ['Sign UDFA', 'Sign · No Team', 'Minicamp Invite']) {
        await expect(form(page).getByRole('button', { name: button })).toBeDisabled();
    }
});
test('U5 bad: closed with the ×, nobody is recorded', { tag: ['@SPECS:udfa', '@GUIDE:udfa', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
    const page = await lead(browser);
    await unranked(page);
    await form(page).locator('.close-button').click();
    await page.waitForTimeout(3000);
    expect(await golive()).toEqual([]);
});
for (const button of ['Sign · No Team', 'Minicamp Invite']) {
    const id = button === 'Minicamp Invite' ? 'U1c' : 'U1b';
    test(`${id} bad: before the draft is over ${button} is not offered`, { tag: ['@SPECS:udfa', '@GUIDE:udfa'] }, async ({ browser }) => {
        const page = await lead(browser, 200);
        await board(page).first().click();
        await page.waitForTimeout(2000);
        await expect(page.getByRole('button', { name: button })).toHaveCount(0);
        expect(await signed()).toEqual([]);
    });
    test(`${id} bad: two clicks on ${button} take one player`, { tag: ['@SPECS:udfa', '@GUIDE:udfa'] }, async ({ browser }) => {
        const page = await lead(browser);
        const count = await board(page).count();
        await board(page).first().click();
        await page.getByRole('button', { name: button }).dblclick();
        await expect(board(page)).toHaveCount(count - 1);
    });
}

/* A position is free text with suggestions: what a click on the field does. */
test.describe('U6 the position field\'s suggestions', () => {
    const tags = { tag: ['@SPECS:udfa', '@GUIDE:udfa', '@SPECS:add-players', '@GUIDE:add-players'] };
    const field = page => form(page).getByLabel('Position', { exact: true });
    const open_ = async browser => {
        const page = await lead(browser);
        await page.getByRole('button', { name: '+ Sign Unranked Player' }).click();
        await field(page).click();
        /* The first click opens the browser's own list; one on the field already in use reads it again. */
        await field(page).click();
        return page;
    };
    test('happy: a click offers the positions players play', tags, async ({ browser }) => {
        const page = await open_(browser);
        const list = await field(page).getAttribute('list');
        await expect.poll(() => page.locator(`[id="${list}"] option`).count()).toBeGreaterThan(3);
    });
    test('bad: it fills nothing in by itself', tags, async ({ browser }) => {
        const page = await open_(browser);
        await expect(field(page)).toHaveValue('');
    });
    test('bad: it signs nobody', tags, async ({ browser }) => {
        await open_(browser);
        expect(await signed()).toEqual([]);
    });
});
