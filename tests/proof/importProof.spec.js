/**
 * Every role x build x file x browser state, on the real builds. Each cell
 * prints what is on screen after the import; the table is judged from that.
 */
import { test, open, loaded } from '../shared/harness';
import { inviteExpert, reseed } from '../shared/emulator.mjs';
import { expect } from '@playwright/test';
import { BUILDS, PLAYER, exported, manage, work, visit, visitor } from '../support/files';
import { answerReview } from '../support/review';
import { draft, openCard, row, settled, tab } from '../support/viewer';
import { pickBoard } from '../support/header';
import { dragTo } from '../fast/helpers';

const FIXTURE = name => `tests/fixtures/sessions/${name}.json`;
const PEOPLE = { visitor: null, expert: 'second@example.com', admin: 'lead@example.com' };
const LIVE = { 'csv visitor': 'live-csv-visitor', 'firebase visitor': 'live-firebase-visitor', 'firebase expert': 'live-firebase-expert', 'firebase admin': 'live-firebase-admin' };
const DB = () => `http://${process.env.EMULATOR_HOST}`;
const PROJECT = () => `demo-w${process.env.TEST_PARALLEL_INDEX ?? 0}`;

/** A project as the setup script leaves one that has only its first admin. */
async function databaseGone() {
    const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
    await fetch(`${DB()}/emulator/v1/projects/${PROJECT()}/databases/(default)/documents`, { method: 'DELETE' });
    const string = v => ({ stringValue: v });
    for (const path of ['email2author/lead@example.com', 'admins/lead@example.com', 'email2author/second@example.com']) {
        await fetch(`${DB()}/v1/projects/${PROJECT()}/databases/(default)/documents/${path}`,
            { method: 'PATCH', headers: owner, body: JSON.stringify({ fields: { invitedBy: string('setup'), addedBy: string('setup') } }) });
    }
}

/** A page of this role on this build. `gone`: the data is out of reach (CSV) or deleted (Firebase). */
async function page_(browser, build, role, { gone } = {}) {
    if (build === 'firebase') {
        if (gone) await databaseGone();
        return (await open(browser, { view: 'roster', email: PEOPLE[role] })).page;
    }
    const context = await visitor(browser, BUILDS.csv);
    if (gone) await context.route('**/data/**', route => route.abort());
    return visit(context, 'roster');
}

/** Changes the work after the file was made: one more on reserve, the tag off, one more pick. */
async function changeWork(page) {
    await tab(page, 'roster');
    const reserve = page.locator('.roster-ir .rv-slot.filled');
    const held = await reserve.count();
    await dragTo(page, page.locator('.roster-grid .rv-slot.filled:not(.roster-ir .rv-slot):not(.roster-cuts .rv-slot)').first(), page.locator('.roster-ir').first());
    await expect(reserve).toHaveCount(held + 1);
    await tab(page, 'scouting');
    await pickBoard(page, 'Mine').catch(async () => {
        await page.locator('.top-panel').getByRole('button', { name: /^(Experts|Mine) ▾$/ }).click();
        await page.getByRole('menuitem', { name: 'Mine', exact: true }).click();
    });
    await openCard(page, PLAYER);
    const avoid = page.locator('.side-panel.right-panel .scouting-tag-btn', { hasText: 'Avoid' });
    await avoid.click();
    await expect(avoid).not.toHaveClass(/active/);
    await tab(page, 'draft');
    await pickBoard(page, 'Consensus');
    await draft(page, 'Arvell Reese');
    await expect(page.locator('.pick-section')).toContainText('#3');
}

/** Picks the file and answers whatever comes up. Returns what came up, in order. */
async function importFile(page, file, { tickAll = false } = {}) {
    const chooser = page.waitForEvent('filechooser');
    await manage(page, 'Import Full Session…');
    await (await chooser).setFiles(file);
    const review = page.locator('.modal-content.add-prospects');
    const list = page.locator('.restore-dialog');
    const confirm = page.getByRole('button', { name: 'Replace everything' });
    const said = page.locator('.app-toast').filter({ hasNotText: /Comparing/ });
    const seen = [];
    await page.evaluate(() => { window.__same = true; });
    for (let step = 0; step < 4; step += 1) {
        const reloaded = () => page.evaluate(() => !window.__same).catch(() => true);
        await expect.poll(async () => await reloaded() || await review.count() + await list.count() + await confirm.count() + await said.count() > 0, { timeout: 90_000 }).toBe(true);
        if (await reloaded()) break;
        if (await review.count()) {
            await expect(review.getByRole('heading')).toContainText(/problem|Import/, { timeout: 60_000 });
            seen.push(`review of ${await review.locator('.ap-hint').innerText().then(t => t.match(/^\d+/)[0])}`);
            await answerReview(page);
            await expect(review).toHaveCount(0);
        } else if (await list.count()) {
            await expect(list).not.toContainText('Comparing', { timeout: 90_000 });
            const lines = await list.locator('label').allInnerTexts();
            seen.push(`list [${lines.map(l => l.trim()).join('; ')}]`);
            // 'Import it and take everything': what differs is ticked by hand.
            const open = list.locator('input[type=checkbox]:enabled:not(:checked)');
            // Clicked, not checked: a ticked box leaves this selection.
            while (tickAll && await open.count()) await open.first().click();
            const go = list.getByRole('button', { name: 'Restore ticked' });
            if (await go.isEnabled()) await go.click();
            else { await list.getByRole('button', { name: 'Close' }).click(); break; }
            await expect.poll(reloaded, { timeout: 120_000 }).toBe(true);
            break;
        } else if (await confirm.count()) {
            seen.push('confirm');
            await confirm.click();
        } else break;
    }
    await settled(page);
    await page.waitForTimeout(1500);
    const toasts = await page.locator('.app-toast').allInnerTexts();
    if (toasts.length) seen.push(`said "${toasts.join(' ').replace(/\s+/g, ' ').trim()}"`);
    return seen.join(' -> ') || 'nothing asked';
}

/** What of a person's work is on screen. */
async function observe(page) {
    const text = async locator => (await locator.first().innerText({ timeout: 8000 }).catch(() => '-')).replace(/\s+/g, ' ').trim();
    await tab(page, 'draft');
    await page.waitForTimeout(800);
    const pick = await text(page.locator('.pick-section'));
    await tab(page, 'roster');
    await page.waitForTimeout(800);
    const reserve = await text(page.locator('.roster-ir'));
    await tab(page, 'scouting');
    await page.waitForTimeout(800);
    const banner = await text(page.getByText(/Showing the data from your file/));
    const tagged = async () => ((await row(page, PLAYER).getByTitle('Avoid').count()) ? 'tagged' : 'not tagged');
    const tags = [];
    const consensus = page.locator('.top-panel').getByRole('button', { name: 'Consensus', exact: true });
    if (await consensus.count()) { await consensus.first().click(); await page.waitForTimeout(800); tags.push(`Consensus ${await tagged()}`); }
    const mine = page.locator('.top-panel').getByRole('button', { name: 'Mine', exact: true });
    const menu = page.locator('.top-panel').getByRole('button', { name: /^(Experts|Mine) ▾$/ });
    let there = false;
    if (await mine.count()) { await mine.first().click(); there = true; } else if (await menu.count()) {
        await menu.first().click();
        const item = page.getByRole('menuitem', { name: 'Mine', exact: true });
        await item.waitFor({ timeout: 3000 }).catch(() => {});
        if (await item.count()) { await item.click(); there = true; } else await page.keyboard.press('Escape');
    }
    await page.waitForTimeout(800);
    tags.push(there ? `Mine ${await tagged()}` : `no board Mine, menu [${(await (async () => { if (!await menu.count()) return []; await menu.first().click(); await page.waitForTimeout(500); const all = await page.getByRole('menuitem').allInnerTexts(); await page.keyboard.press('Escape'); return all; })()).join('/')}] buttons [${(await page.locator('.top-panel button').allInnerTexts()).join('/').replace(/\s+/g, ' ')}]`);
    return `draft ${pick.match(/#\d+/)?.[0] ?? '-'}, Thornton ${/Thornton/.test(reserve) ? 'on IR' : 'not on IR'}, reserve ${reserve.match(/\d+/)?.[0] ?? '-'}, `
        + `${tags.join(', ')}${banner === '-' ? '' : ', file data shown'}`;
}

const CELLS = [['csv', 'visitor'], ['firebase', 'visitor'], ['firebase', 'expert'], ['firebase', 'admin']];

for (const [build, role] of CELLS) {
    for (const kind of ['new', 'live', 'master']) {
        for (const state of ['same', 'empty', 'gone']) {
            test(`${role} | ${build} | ${kind} | ${state}`, async ({ browser }) => {
                test.setTimeout(400_000);
                let file = kind === 'master' ? FIXTURE('master') : FIXTURE(LIVE[`${build} ${role}`]);
                let page = null;
                // A file of this build: made here, by this role, after some work.
                if (kind === 'new' || state === 'same') {
                    page = await page_(browser, build, role);
                    await tab(page, 'scouting');
                    await work(page);
                    if (kind === 'new') file = await exported(page, 'new');
                }
                if (state !== 'same') page = await page_(browser, build, role, { gone: state === 'gone' });
                else await page.reload().then(() => (build === 'firebase' ? loaded(page, PEOPLE[role] ?? undefined) : settled(page)));
                let before = '';
                if (state === 'same') {
                    await changeWork(page);
                    before = `changed to: ${await observe(page)} -> `;
                    await page.reload();
                    await (build === 'firebase' ? loaded(page, PEOPLE[role] ?? undefined) : settled(page));
                }
                const asked = await importFile(page, file, { tickAll: state === 'same' }).catch(e => `FAILED: ${e.message.split('\n')[0]}`);
                const then = await observe(page).catch(e => `FAILED to look: ${e.message.split('\n')[0]}`);
                let back = '';
                if (state === 'gone' && kind === 'live') {
                    // The data returns: is what the file brought still here?
                    if (build === 'firebase') await reseed();
                    if (PEOPLE[role]) await inviteExpert(PEOPLE[role]);
                    else await page.context().unroute('**/data/**');
                    await page.reload();
                    await (build === 'firebase' ? loaded(page, PEOPLE[role] ?? undefined) : settled(page));
                    back = ` | data back: ${await observe(page)}`;
                }
                console.log(`CELL | ${role} | ${build} | ${kind} | ${state} | ${before}${asked} | ${then}${back}`);
            });
        }
    }
}
