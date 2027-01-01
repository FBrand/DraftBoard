/**
 * The depth charts' tools: maintaining and publishing the official one, taking it over, filling gaps,
 * CSV out and back in, and reset. Rows F7, F9, F10 and F11 of tests/golive/INVENTORY.md.
 */
import { readFileSync } from 'node:fs';
import { collection, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded, openSeasons, reloads } from '../../shared/harness';
import { more, openMore, moreItem } from '../../support/header';
import { dragTo } from '../../fast/helpers';

const ME = 'second@example.com';
const OTHER = 'lead@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const grid = page => page.locator('.roster-grid').first();
const filled = page => grid(page).locator('.rv-slot.filled');
const bar = page => page.locator('.official-bar');
const control = page => page.locator('.lead-control').filter({ hasText: /maintain|access/i });

for (const [stage, view, resetName, exportName, importName] of [
    ['rosterState', 'roster', 'Reset Roster', 'Export Roster CSV', 'Import Roster CSV'],
    ['fa_state_v1', 'fa', 'Reset Free Agency', 'Export Candidates CSV', 'Import Candidates CSV'],
]) {
    test.describe(view, () => {
        /** Who stands how often where, on one chart: "row:spot" for everybody. */
        const chart = async (scope) => {
            const base = `seasons/${await season()}/charts/${stage}/scopes/${scope}`;
            const found = [];
            const rows = Object.entries(await collection(`${base}/rows`)).sort(([, a], [, b]) => `${a.f}${a.order}`.localeCompare(`${b.f}${b.order}`));
            rows.forEach(([, r]) => (r.s ?? []).forEach((slot, n) => { if (slot?.i) found.push(`${r.f} ${r.order} ${n} ${slot.i}`); }));
            Object.entries(await collection(`${base}/bands`)).forEach(([id, d]) => Object.values(d).filter(Array.isArray)
                .forEach(list => list.forEach((slot) => { if (slot?.i) found.push(`${id} ${slot.i}`); })));
            return found.sort();
        };
        /* An export has no gaps inside a section (SPEC §7): the order in a row, not the spot's number. */
        const closed = list => list.map((line) => {
            const part = line.split(' ');
            if (part.length !== 4) return line;
            const [f, order, n, id] = part;
            const before = list.filter(l => l.startsWith(`${f} ${order} `) && Number(l.split(' ')[2]) < Number(n)).length;
            return `${f} ${order} #${before} ${id}`;
        }).sort();
        const who = list => list.map(line => line.split(' ').at(-1)).sort();
        const official = async () => {
            const ids = Object.keys(await collection(`seasons/${await season()}/charts/${stage}/scopes`));
            return ids.find(id => /official/i.test(id)) ?? 'official';
        };

        async function mine(browser, email = ME) {
            await put('settings/show', { s: await season() });
            const it = await open(browser, { view, email });
            await it.page.setViewportSize({ width: 2400, height: 2400 });
            await expect(filled(it.page).first()).toBeVisible({ timeout: 45_000 });
            await it.page.waitForTimeout(3000);
            return it;
        }
        /** Somebody of one's own cut: a change that makes the chart one's own and stored. */
        async function cut(it) {
            const before = (await chart(it.uid)).length;
            await dragTo(it.page, filled(it.page).first(), it.page.locator('.roster-cuts').first());
            await expect.poll(async () => (await chart(it.uid)).length, { timeout: 30_000 }).toBeGreaterThan(0);
            await it.page.waitForTimeout(3000);
            return before;
        }
        async function maintain(it) {
            await it.page.getByRole('button', { name: 'Maintain it' }).click();
            await expect(it.page.getByText(/You maintain the official/)).toBeVisible({ timeout: 30_000 });
        }
        async function publish(it) {
            await bar(it.page).getByRole('button', { name: 'Make official' }).click();
            await it.page.locator('.modal-content').getByRole('button', { name: 'Make official' }).click();
            await it.page.waitForTimeout(5000);
        }

        test('F10 happy: maintaining is taken on and given up', { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
            const { page } = await mine(browser);
            await page.getByRole('button', { name: 'Maintain it' }).click();
            await expect(page.getByText(/You maintain the official/)).toBeVisible({ timeout: 30_000 });
            await control(page).getByRole('button', { name: 'Release' }).click();
            await expect(page.getByRole('button', { name: 'Maintain it' })).toBeVisible({ timeout: 30_000 });
        });
        test('F10 bad: taken on by two at once, one of them maintains it', { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
            const a = await mine(browser);
            const b = await mine(browser, OTHER);
            await Promise.all([a, b].map(it => it.page.getByRole('button', { name: 'Maintain it' }).click()));
            await a.page.waitForTimeout(8000);
            const told = await Promise.all([a, b].map(it => it.page.getByText(/You maintain the official/).count()));
            expect(told.filter(Boolean).length).toBe(1);
        });
        test('F9 bad: without maintaining it, "Make official" is not offered', { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
            const { page } = await mine(browser);
            await expect(bar(page).getByRole('button', { name: 'Make official' })).toHaveCount(0);
        });
        test('F9c bad: Cancel on "Make official" publishes nothing', { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
            const it = await mine(browser);
            await cut(it);
            await maintain(it);
            const was = await chart(await official());
            await bar(it.page).getByRole('button', { name: 'Make official' }).click();
            await it.page.locator('.modal-content').getByRole('button', { name: 'Cancel' }).click();
            await it.page.waitForTimeout(4000);
            expect(await chart(await official())).toEqual(was);
        });
        test('F9c happy: published, then taken by another expert, nobody is lost', { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
            const a = await mine(browser);
            await cut(a);
            await maintain(a);
            await publish(a);
            const published = await chart(await official());
            expect(published).toEqual(await chart(a.uid));
            const b = await mine(browser, OTHER);
            await cut(b);
            await cut(b);
            const before = who(await chart(b.uid));
            await bar(b.page).getByRole('button', { name: 'Take official' }).click();
            await b.page.locator('.modal-content').getByRole('button', { name: 'Take official' }).click();
            await b.page.waitForTimeout(6000);
            const after = await chart(b.uid);
            /* Taken means taken: everybody stands where the official chart has them. */
            expect(closed(published).filter(line => !line.startsWith('cuts') && !closed(after).includes(line))).toEqual([]);
            expect(before.filter(id => !who(after).includes(id))).toEqual([]);
            expect(new Set(who(after)).size).toBe(after.length);
            expect(await chart(await official())).toEqual(published);
        });
        test('F9a bad: Cancel on "Take official" keeps my chart', { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
            const a = await mine(browser);
            await maintain(a);
            await cut(a);
            await publish(a);
            const b = await mine(browser, OTHER);
            await cut(b);
            await cut(b);
            const was = await chart(b.uid);
            await bar(b.page).getByRole('button', { name: 'Take official' }).click();
            await b.page.locator('.modal-content').getByRole('button', { name: 'Cancel' }).click();
            await b.page.waitForTimeout(5000);
            expect(await chart(b.uid)).toEqual(was);
        });
        test('F9a bad: in a season only looked at, "Take official" is not offered', { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions', '@SPECS:seasons', '@GUIDE:seasons'] }, async ({ browser }) => {
            const it = await mine(browser);
            await cut(it);
            await openSeasons(it.page);
            await it.page.locator('#season-year').fill('2031');
            await reloads(it.page, ME, () => it.page.getByRole('button', { name: /Roll over/i }).click());
            await it.page.waitForTimeout(3000);
            await openSeasons(it.page);
            await reloads(it.page, ME, () => it.page.locator('.season-row', { hasText: '2026' }).locator('.season-open').click());
            await it.page.locator('.view-tabbar button', { hasText: view === 'roster' ? 'Roster' : 'Free Agency' }).click();
            await expect(filled(it.page).first()).toBeVisible({ timeout: 45_000 });
            await it.page.waitForTimeout(3000);
            await expect(it.page.getByRole('button', { name: 'Take official' })).toHaveCount(0);
        });
        /* Emptied by Reset: "Fill gaps" keeps what I cut cut, so a cut leaves it nothing to fill. Free agency's reset does not empty. */
        if (view === 'roster') test('F9b happy: my emptied roster is filled from the official one', { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
            const a = await mine(browser);
            await maintain(a);
            await cut(a);
            await publish(a);
            const b = await mine(browser, OTHER);
            await cut(b);
            await more(b.page, resetName);
            const back = b.page.getByLabel('Back up first');
            if (await back.count()) await back.uncheck();
            await b.page.getByRole('button', { name: 'Reset', exact: true }).click();
            await b.page.getByRole('button', { name: 'OK', exact: true }).click();
            await expect(filled(b.page)).toHaveCount(0, { timeout: 30_000 });
            await b.page.waitForTimeout(3000);
            await bar(b.page).getByRole('button', { name: 'Fill gaps from official' }).click();
            await expect.poll(() => filled(b.page).count(), { timeout: 30_000 }).toBeGreaterThan(20);
        });
        test('F9b bad: "Fill gaps" removes nobody, moves nobody and doubles nobody', { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
            const a = await mine(browser);
            await maintain(a);
            await cut(a);
            await publish(a);
            const b = await mine(browser, OTHER);
            await cut(b);
            await dragTo(b.page, filled(b.page).nth(3), b.page.locator('.roster-cuts').first());
            await b.page.waitForTimeout(3000);
            const before = await chart(b.uid);
            await bar(b.page).getByRole('button', { name: 'Fill gaps from official' }).click();
            await b.page.waitForTimeout(6000);
            const after = await chart(b.uid);
            expect.soft(before.filter(line => !after.includes(line) && !line.startsWith('cuts'))).toEqual([]);
            expect.soft(who(before).filter(id => !who(after).includes(id))).toEqual([]);
            expect(new Set(who(after)).size).toBe(after.length);
        });
        test('F11 bad: Cancel on reset keeps my chart', { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
            const it = await mine(browser);
            await cut(it);
            const was = await chart(it.uid);
            await more(it.page, resetName);
            await it.page.getByRole('button', { name: 'Cancel', exact: true }).click();
            await it.page.waitForTimeout(4000);
            expect(await chart(it.uid)).toEqual(was);
        });
        test(`F11 happy: reset leaves the official chart alone and mine is ${view === 'fa' ? 'as it is' : 'empty'}`, { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
            const a = await mine(browser);
            await maintain(a);
            await cut(a);
            await publish(a);
            const published = await chart(await official());
            const b = await mine(browser, OTHER);
            await cut(b);
            await more(b.page, resetName);
            const back = b.page.getByLabel('Back up first');
            if (await back.count()) await back.uncheck();
            await b.page.getByRole('button', { name: 'Reset', exact: true }).click();
            await b.page.waitForTimeout(6000);
            await b.page.reload();
            await loaded(b.page, OTHER);
            await expect(grid(b.page)).toBeVisible({ timeout: 45_000 });
            await b.page.waitForTimeout(3000);
            expect(await chart(await official())).toEqual(published);
            if (view === 'roster') {
                expect(await chart(b.uid)).toEqual([]);
                await expect(filled(b.page)).toHaveCount(0);
            } else {
                const own = await chart(b.uid);
                if (own.length) expect(who(own)).toEqual(who(published));
                await expect(filled(b.page).first()).toBeVisible();
            }
        });
        test('F7 happy: exported and imported again, everybody stands where they stood', { tag: ['@SPECS:files', '@GUIDE:files'] }, async ({ browser }) => {
            const it = await mine(browser);
            await cut(it);
            const was = await chart(it.uid);
            const download = it.page.waitForEvent('download');
            await more(it.page, exportName);
            const text = readFileSync(await (await download).path(), 'utf8');
            await dragTo(it.page, filled(it.page).first(), it.page.locator('.roster-cuts').first());
            await expect.poll(() => chart(it.uid), { timeout: 30_000 }).not.toEqual(was);
            await openMore(it.page);
            const chooser = it.page.waitForEvent('filechooser');
            await moreItem(it.page, importName).click();
            await (await chooser).setFiles({ name: 'in.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });
            await it.page.locator('.modal-content.add-prospects').getByRole('button', { name: /^Import/ }).click();
            await it.page.waitForTimeout(6000);
            expect(closed(await chart(it.uid))).toEqual(closed(was));
        });
        test('F9 happy: "Make official" reaches another person\'s open page', { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions'] }, async ({ browser }) => {
            const a = await mine(browser);
            const b = await mine(browser, OTHER);
            await bar(b.page).waitFor();
            await b.page.getByRole('button', { name: 'Official', exact: true }).click().catch(() => {});
            await maintain(a);
            const gone = (await filled(a.page).first().innerText()).split('\n')[0].trim();
            await cut(a);
            await publish(a);
            await expect(b.page.locator('.roster-grid').first()).toBeVisible({ timeout: 30_000 });
            await expect(b.page.locator('.roster-grid').first().getByText(gone, { exact: true })).toHaveCount(0, { timeout: 30_000 });
        });
        test('F7 bad: after a junk file is confirmed, Undo brings the chart back', { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
            const it = await mine(browser);
            await cut(it);
            const was = await chart(it.uid);
            await openMore(it.page);
            const chooser = it.page.waitForEvent('filechooser');
            await moreItem(it.page, importName).click();
            await (await chooser).setFiles({ name: 'in.csv', mimeType: 'text/csv', buffer: Buffer.from('{"a":1}') });
            await it.page.locator('.modal-content.add-prospects').getByRole('button', { name: /^Import/ }).click();
            await it.page.waitForTimeout(6000);
            const undo = it.page.getByRole('button', { name: 'Undo', exact: true });
            expect(await undo.isEnabled(), 'Undo is offered after the import').toBe(true);
            await undo.click();
            await expect.poll(() => chart(it.uid), { timeout: 30_000 }).toEqual(was);
        });
        test('F7 bad: a file cut off halfway is named for what it holds, and nothing changes unconfirmed', { tag: ['@SPECS:files', '@GUIDE:files'] }, async ({ browser }) => {
            const it = await mine(browser);
            await cut(it);
            const was = await chart(it.uid);
            const download = it.page.waitForEvent('download');
            await more(it.page, exportName);
            const text = readFileSync(await (await download).path(), 'utf8');
            await openMore(it.page);
            const chooser = it.page.waitForEvent('filechooser');
            await moreItem(it.page, importName).click();
            const half = text.slice(0, text.lastIndexOf('\n', text.length / 2) + 1);
            await (await chooser).setFiles({ name: 'in.csv', mimeType: 'text/csv', buffer: Buffer.from(half) });
            const window_ = it.page.locator('.modal-content.add-prospects');
            await expect(window_).toBeVisible();
            /* SPEC §7: a file is taken as correct within itself. The window says how many and that it replaces. */
            await expect(window_).toContainText(/\d+ players in this file\. It replaces the current depth chart/);
            expect(await chart(it.uid)).toEqual(was);
        });
        for (const [what, text] of [['empty', ''], ['not a chart', '{"a":1}'], ['a header only', 'position,name\n'],
            ['a picks file', 'pick,name,position,school,team\n1,Ansel Quimby,QB,Nowhere,KC\n']]) {
            test(`F7 bad: a file that is ${what} changes nothing and says so`, { tag: ['@SPECS:files', '@GUIDE:files'] }, async ({ browser }) => {
                const it = await mine(browser);
                await cut(it);
                const was = await chart(it.uid);
                await openMore(it.page);
                const chooser = it.page.waitForEvent('filechooser');
                await moreItem(it.page, importName).click();
                await (await chooser).setFiles({ name: 'in.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });
                await it.page.waitForTimeout(3000);
                const confirm = it.page.locator('.modal-content.add-prospects').getByRole('button', { name: /^Import/ });
                if (await confirm.count() && await confirm.isEnabled()) await confirm.click();
                await it.page.waitForTimeout(4000);
                expect(await chart(it.uid)).toEqual(was);
                await expect(it.page.locator('body')).toContainText(/no players|not |could|nothing|empty|0 /i);
            });
        }
    });
}

/* The button beside an official chart's maintainer, for the administrator. */
test.describe('F10b release another\'s role on a chart', () => {
    const tags = { tag: ['@SPECS:chart-versions', '@GUIDE:chart-versions', '@SPECS:sign-in', '@GUIDE:sign-in'] };
    const ADMIN = 'boss@example.com';
    const release = page => page.getByRole('button', { name: 'Release their role' });
    const on = async (browser, email) => {
        const s = Object.entries(await collection('seasons')).find(([, x]) => x.y === 2026)[0];
        await put('settings/show', { s });
        const { page } = await open(browser, { view: 'roster', email });
        await page.setViewportSize({ width: 2400, height: 2400 });
        await page.waitForTimeout(3000);
        return page;
    };
    const held = async browser => {
        const theirs = await on(browser, 'second@example.com');
        await theirs.getByRole('button', { name: 'Maintain it' }).click();
        await expect(theirs.getByText(/You maintain the official/)).toBeVisible({ timeout: 30_000 });
        await put(`admins/${ADMIN}`, { addedBy: 'test-harness' });
        const page = await on(browser, ADMIN);
        await expect(release(page)).toBeVisible({ timeout: 30_000 });
        return { page, theirs };
    };
    const yes = page => page.locator('.rv-inline-dialog .save-pill');
    test('happy: asked first, then the holder is told and it is free', tags, async ({ browser }) => {
        const { page, theirs } = await held(browser);
        await release(page).click();
        await yes(page).click();
        await expect(release(page)).toHaveCount(0, { timeout: 30_000 });
        await expect(theirs.getByText(/You maintain the official/)).toHaveCount(0, { timeout: 30_000 });
    });
    test('bad: Cancel leaves the role where it was', tags, async ({ browser }) => {
        const { page, theirs } = await held(browser);
        await release(page).click();
        await page.locator('.rv-inline-dialog .cancel-pill').click();
        await page.waitForTimeout(3000);
        await expect(release(page)).toBeVisible();
        await expect(theirs.getByText(/You maintain the official/)).toBeVisible();
    });
    test('bad: one who is no administrator is not offered it', tags, async ({ browser }) => {
        const theirs = await on(browser, 'second@example.com');
        await theirs.getByRole('button', { name: 'Maintain it' }).click();
        await expect(theirs.getByText(/You maintain the official/)).toBeVisible({ timeout: 30_000 });
        const page = await on(browser, 'other@example.com');
        await expect(release(page)).toHaveCount(0);
    });
});
