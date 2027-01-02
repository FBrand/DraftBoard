/**
 * The end of the draft, and signings beside picks: rows D1, D4, D12 and U1 of tests/golive/INVENTORY.md.
 * The draft is set to the last picks; what stands before them does not matter here.
 */
import { readFileSync } from 'node:fs';
import { collection, doc, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';
import { more } from '../../support/header';

const LEAD = 'lead@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const headline = page => page.locator('.pick-info:visible').first();
const available = page => page.locator('.left-panel .player-card:not(.drafted)');
const nameOf = async card => (await card.locator('.player-name').first().innerText()).trim();
const undo = page => page.getByRole('button', { name: 'Undo', exact: true });
const clock = async () => (await doc(`draft_state/${await season()}`)).value.currentPick;
const held = async () => Object.values(await collection('players'))
    .filter(p => p.y === 2026 && p.k != null).sort((a, b) => a.k - b.k).map(p => `${p.k} ${p.n}`);
const signed = async () => Object.values(await collection('players'))
    .filter(p => p.y === 2026 && p.u === true).map(p => p.n).sort();
const stored = list => expect.poll(held, { timeout: 30_000 }).toEqual(list);

/** The lead, `left` picks before the end. */
async function nearTheEnd(browser, left) {
    const s = await season();
    await put('settings/show', { s });
    for (const [id, p] of Object.entries(await collection('players')).filter(([, p]) => p.y === 2026)) {
        await put(`players/${id}`, Object.fromEntries(Object.entries(p).filter(([k]) => !['k', 't', 'u', 'd'].includes(k))));
    }
    await put(`draft_state/${s}`, { value: { currentPick: 258 - left, ourPicksLeft: [] } });
    const { page: viewer } = await open(browser);
    const { page } = await open(browser, { email: LEAD });
    await more(page, 'Run official Draft');
    await expect(page.locator('.lead-control')).toHaveText('You are leading', { timeout: 30_000 });
    return { page, viewer };
}
async function take(page, n = 1) {
    const card = available(page).nth(n);
    const name = await nameOf(card);
    await card.click();
    return name;
}
async function signing(page) {
    const card = available(page).nth(1);
    const name = await nameOf(card);
    await card.click();
    await page.getByRole('button', { name: 'Sign UDFA' }).click();
    await expect.poll(signed, { timeout: 30_000 }).toContain(name);
    return name;
}

test('D1 happy: picks 256 and 257 finish the draft, for the follower too, and after a reload', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead'] }, async ({ browser }) => {
    const { page, viewer } = await nearTheEnd(browser, 2);
    const first = await take(page);
    await stored([`256 ${first}`]);
    await expect(headline(viewer)).toContainText('#257');
    const last = await take(page);
    await stored([`256 ${first}`, `257 ${last}`]);
    await expect.poll(clock).toBe(258);
    for (const screen of [page, viewer]) await expect(headline(screen)).toContainText('DRAFT COMPLETE');
    await page.reload();
    await loaded(page, LEAD);
    await expect(headline(page)).toContainText('DRAFT COMPLETE');
    await expect(headline(page)).not.toContainText('#258');
});
test('D1 bad: after the last pick, a click and a double click take no further pick', { tag: ['@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
    const { page } = await nearTheEnd(browser, 1);
    const last = await take(page);
    await stored([`257 ${last}`]);
    await expect(headline(page)).toContainText('DRAFT COMPLETE');
    await available(page).nth(1).dblclick();
    await page.waitForTimeout(4000);
    expect(await held()).toEqual([`257 ${last}`]);
    expect(await clock()).toBe(258);
    expect(await signed()).toEqual([]);
});
test('D1 bad: a double click on the last card takes one pick, not two', { tag: ['@SPECS:player-card', '@GUIDE:player-card', '@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
    const { page } = await nearTheEnd(browser, 2);
    await available(page).nth(1).dblclick();
    await page.waitForTimeout(4000);
    expect((await held()).length).toBe(1);
    expect(await clock()).toBe(257);
});
test('D4 happy: Undo from a finished draft puts pick 257 back on the clock', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
    const { page, viewer } = await nearTheEnd(browser, 1);
    await take(page);
    await expect(headline(page)).toContainText('DRAFT COMPLETE');
    await undo(page).click();
    await stored([]);
    await expect.poll(clock).toBe(257);
    for (const screen of [page, viewer]) await expect(headline(screen)).toContainText('#257');
});
test('D4 bad: with a signing made since, Undo after a reload takes the last pick, never the signing', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:udfa', '@GUIDE:udfa', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
    const { page } = await nearTheEnd(browser, 1);
    const last = await take(page);
    await stored([`257 ${last}`]);
    const name = await signing(page);
    await page.reload();
    await loaded(page, LEAD);
    await expect(page.locator('.lead-control')).toHaveText('You are leading', { timeout: 30_000 });
    await undo(page).click();
    await expect.poll(clock, { timeout: 30_000 }).toBe(257);
    await stored([]);
    expect(await signed()).toEqual([name]);
});
/* SPEC §10: Undo steps back through what was done, newest first. */
test('D4 bad: straight after a signing, Undo takes the signing back and leaves the pick', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:udfa', '@GUIDE:udfa', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
    const { page } = await nearTheEnd(browser, 1);
    const last = await take(page);
    await stored([`257 ${last}`]);
    await signing(page);
    await undo(page).click();
    await expect.poll(signed, { timeout: 30_000 }).toEqual([]);
    expect(await held()).toEqual([`257 ${last}`]);
    expect(await clock()).toBe(258);
});
test('D12 bad: a reset with signings clears the picks and keeps every signing', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:udfa', '@GUIDE:udfa', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
    const { page, viewer } = await nearTheEnd(browser, 1);
    await take(page);
    await expect(headline(page)).toContainText('DRAFT COMPLETE');
    const names = [await signing(page), await signing(page)].sort();
    await more(page, 'Reset Draft');
    await page.getByLabel('Back up first').uncheck();
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await stored([]);
    expect(await signed()).toEqual(names);
    await expect(headline(viewer)).toContainText('#1');
});

test('D3 bad: the last pick of a finished draft can be swapped, and the draft stays finished', { tag: ['@SPECS:draft', '@GUIDE:draft'] }, async ({ browser }) => {
    const { page, viewer } = await nearTheEnd(browser, 1);
    await take(page);
    await expect(headline(page)).toContainText('DRAFT COMPLETE');
    await page.getByRole('button', { name: 'Swap the player at pick 257', exact: true }).click();
    await page.getByLabel('Player Name', { exact: true }).fill('Ansel Quimby');
    await page.getByLabel('Position', { exact: true }).fill('QB');
    await page.getByRole('button', { name: 'Swap', exact: true }).click();
    await stored(['257 Ansel Quimby']);
    expect(await clock()).toBe(258);
    for (const screen of [page, viewer]) await expect(headline(screen)).toContainText('DRAFT COMPLETE');
});
test('D6 bad: a picks file loaded over a draft with signings leaves every signing', { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:draft', '@GUIDE:draft', '@SPECS:udfa', '@GUIDE:udfa'] }, async ({ browser }) => {
    const { page } = await nearTheEnd(browser, 1);
    const last = await take(page);
    await stored([`257 ${last}`]);
    const download = page.waitForEvent('download');
    await more(page, 'Export Picks');
    const text = readFileSync(await (await download).path(), 'utf8');
    const name = await signing(page);
    await undo(page).click();
    await expect.poll(signed, { timeout: 30_000 }).toEqual([]);
    const again = await signing(page);
    expect(again).toBe(name);
    const chooser = page.waitForEvent('filechooser');
    await more(page, 'Load Picks');
    await (await chooser).setFiles({ name: 'picks.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });
    await page.locator('.modal-content.add-prospects').getByRole('button', { name: 'Import', exact: true }).click();
    await page.waitForTimeout(5000);
    await stored([`257 ${last}`]);
    expect(await signed()).toEqual([name]);
});
test('D9 bad: undo and reset in a private draft touch neither the official picks nor its signings', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead', '@SPECS:udfa', '@GUIDE:udfa', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
    const { page: leading } = await nearTheEnd(browser, 1);
    const last = await take(leading);
    const name = await signing(leading);
    await stored([`257 ${last}`]);
    const { page } = await open(browser, { email: 'second@example.com' });
    await more(page, 'Run private Draft');
    if (await undo(page).isEnabled()) await undo(page).click();
    await more(page, 'Reset Draft');
    const back = page.getByLabel('Back up first');
    if (await back.count()) await back.uncheck();
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await page.waitForTimeout(5000);
    expect(await held()).toEqual([`257 ${last}`]);
    expect(await signed()).toEqual([name]);
    expect(await clock()).toBe(258);
    await expect(headline(leading)).toContainText('DRAFT COMPLETE');
});

test('D4 bad: Undo after Update Our Picks here does not take back the picks made since in another tab', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
    const { page } = await nearTheEnd(browser, 6);
    await more(page, 'Update Our Picks');
    await page.locator('.modal-content textarea').fill('255, 257');
    await page.getByRole('button', { name: 'Save Changes' }).click();
    await expect.poll(async () => (await doc(`draft_state/${await season()}`)).value.ourPicksLeft).toEqual([255, 257]);
    const second = await page.context().newPage();
    await second.goto('/');
    await loaded(second, LEAD);
    const before = (await held()).length;
    for (let n = 1; n <= 3; n += 1) {
        await take(second);
        await expect.poll(async () => (await held()).length, { timeout: 30_000 }).toBe(before + n);
    }
    const picks = await held();
    const at = await clock();
    await page.waitForTimeout(3000);
    if (await undo(page).isEnabled()) await undo(page).click();
    await page.waitForTimeout(5000);
    /* One's Undo takes back the latest pick, and only that. */
    expect.soft(await clock()).toBe(at - 1);
    expect(await held()).toEqual(picks.slice(0, -1));
});

test('D4 bad: Undo after a swap here does not take back the picks made since in another tab', { tag: ['@SPECS:draft', '@GUIDE:draft', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
    const { page } = await nearTheEnd(browser, 6);
    const early = await take(page);
    await stored([`252 ${early}`]);
    await page.getByRole('button', { name: 'Swap the player at pick 252', exact: true }).click();
    await page.getByLabel('Player Name', { exact: true }).fill('Ansel Quimby');
    await page.getByLabel('Position', { exact: true }).fill('QB');
    await page.getByRole('button', { name: 'Swap', exact: true }).click();
    await stored(['252 Ansel Quimby']);
    const second = await page.context().newPage();
    await second.goto('/');
    await loaded(second, LEAD);
    const before = (await held()).length;
    for (let n = 1; n <= 3; n += 1) {
        await take(second);
        await expect.poll(async () => (await held()).length, { timeout: 30_000 }).toBe(before + n);
    }
    const picks = await held();
    const at = await clock();
    await page.waitForTimeout(3000);
    if (await undo(page).isEnabled()) await undo(page).click();
    await page.waitForTimeout(5000);
    /* One's Undo takes back the latest pick, and only that. */
    expect.soft(await clock()).toBe(at - 1);
    expect(await held()).toEqual(picks.slice(0, -1));
});
