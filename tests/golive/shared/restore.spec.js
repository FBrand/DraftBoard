/** Backup import on the shared build: rows M12b, M12d and M13d. */
import { readFileSync, writeFileSync } from 'node:fs';
import { collection, doc, put, remove } from '../../shared/emulator.mjs';
import { test, expect, open, loaded, openSeasons, reloads } from '../../shared/harness';
import { downloadBackup, importBackup, more } from '../../support/header';

const BOSS = 'boss@example.com';
const ME = 'second@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const list = page => page.locator('.restore-dialog');
const restore = page => list(page).getByRole('button', { name: 'Restore ticked' });
const banner = page => page.locator('.backup-due', { hasText: 'Showing the data from your file' });
const said = page => page.getByText(/^Restored:|^Not restored:/);

async function signedIn(browser, email) {
    await put('settings/show', { s: await season() });
    await put(`admins/${BOSS}`, { addedBy: 'test-harness' });
    return open(browser, { email });
}
const exported = page => downloadBackup(page, test.info().outputPath('backup.json'));
async function offered(page, file) {
    await importBackup(page, file);
    await expect(restore(page)).toBeVisible({ timeout: 90_000 });
    await expect(list(page)).not.toContainText('Comparing', { timeout: 90_000 });
}
/** A shared board's entry, and a way to take it out. */
async function sharedEntry() {
    const board = 'b_consensus_s_2026';
    const [[id, was]] = Object.entries(await collection(`boards/${board}/entries`));
    return { path: `boards/${board}/entries/${id}`, was };
}

test.describe('M12d admin restores published data', () => {
    async function lost(browser, email) {
        const it = await signedIn(browser, email);
        const file = await exported(it.page);
        const entry = await sharedEntry();
        await remove(entry.path);
        await it.page.reload();
        await loaded(it.page, email);
        await offered(it.page, file);
        return { ...it, ...entry };
    }
    const line = page => list(page).getByRole('checkbox', { name: /board 2026: 1 missing/ });

    test('happy: what is missing is ticked and comes back', { tag: ['@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
        const { page, path, was } = await lost(browser, BOSS);
        await expect(line(page)).toBeChecked();
        await restore(page).click();
        await expect(said(page)).toContainText('Restored:', { timeout: 90_000 });
        await expect.poll(async () => (await doc(path))?.r).toBe(was.r);
    });
    test('bad: somebody who is no admin is not offered it', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in', '@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
        const { page, path } = await lost(browser, ME);
        await expect(list(page)).toContainText(/only an admin/i);
        await expect(line(page)).toHaveCount(0);
        expect(await doc(path) ?? null).toBeNull();
    });
    /* The window's own words; the file holds an entry the database does not. */
    test('bad: it does not claim the database holds everything while an entry is gone', { tag: ['@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
        const { page } = await lost(browser, ME);
        await expect(list(page)).not.toContainText('The database holds everything in this file');
    });
    test('bad: closed, nothing is written', { tag: ['@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
        const { page, path } = await lost(browser, BOSS);
        await list(page).getByRole('button', { name: 'Close' }).click();
        await expect(list(page)).toHaveCount(0);
        await page.waitForTimeout(3000);
        expect(await doc(path) ?? null).toBeNull();
    });
    test('bad: what changed since is not put back unasked', { tag: ['@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
        const { page } = await signedIn(browser, BOSS);
        const file = await exported(page);
        const gone = await sharedEntry();
        const [other] = Object.keys(await collection(gone.path.replace(/\/[^/]+$/, ''))).filter(id => !gone.path.endsWith(id));
        const changed = gone.path.replace(/[^/]+$/, other);
        await put(changed, { ...await doc(changed), r: 7 });
        await remove(gone.path);
        await page.reload();
        await loaded(page, BOSS);
        await offered(page, file);
        await expect(list(page).getByRole('checkbox', { name: /board 2026: 1 different/ })).not.toBeChecked();
        await restore(page).click();
        await expect(said(page)).toContainText('Restored:', { timeout: 90_000 });
        await expect.poll(async () => !!await doc(gone.path)).toBe(true);
        expect((await doc(changed)).r).toBe(7);
    });
});

test.describe('M12b a stranger\x27s file', () => {
    /** Another expert's file, with their private board in it, opened by me. */
    async function theirs(browser) {
        const other = await signedIn(browser, 'other@example.com');
        const s = await season();
        const [, shared] = Object.entries(await collection('boards')).find(([, b]) => !b.o && b.s === s && !b.x);
        await put('boards/b_theirs', { ...shared, o: other.uid, v: 'private', l: 'Theirs', g: 'theirs' });
        await other.page.reload();
        await loaded(other.page, 'other@example.com');
        const file = await exported(other.page);
        await remove('boards/b_theirs');
        const it = await open(browser, { email: ME });
        await offered(it.page, file);
        return { ...it, file };
    }
    test('happy: it is read and listed before anything is written', { tag: ['@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
        const { page } = await theirs(browser);
        await expect(list(page)).toContainText('Never restored');
        expect(await doc('boards/b_theirs') ?? null).toBeNull();
    });
    /* The window: "Never restored: other people's private boards". */
    test('bad: their private board is in the file, and is neither offered nor written', { tag: ['@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
        const { page, file } = await theirs(browser);
        expect(readFileSync(file, 'utf8')).toContain('b_theirs');
        await expect(list(page).getByRole('checkbox', { name: /Theirs/ })).toHaveCount(0);
        if (await restore(page).isEnabled()) {
            await restore(page).click();
            await expect(said(page)).toBeVisible({ timeout: 90_000 });
        }
        expect(await doc('boards/b_theirs') ?? null).toBeNull();
    });
});

test.describe('M13d back to live', () => {
    /** A visitor who shows a file's data, taken before a player was renamed. */
    async function onFile(browser) {
        await put('settings/show', { s: await season() });
        const { page } = await open(browser);
        const file = await exported(page);
        const [id, player] = Object.entries(await collection('players')).find(([, p]) => p.n === 'Fernando Mendoza');
        await put(`players/${id}`, { ...player, n: 'Renamed Since', m: Date.now() });
        await page.reload();
        await loaded(page);
        await importBackup(page, file);
        const confirm = page.locator('.modal-content', { hasText: 'Import backup?' });
        await confirm.getByRole('checkbox', { name: /published data/ }).check();
        await confirm.getByRole('button', { name: 'Replace everything' }).click();
        await expect(banner(page)).toBeVisible({ timeout: 90_000 });
        return page;
    }
    test('happy: the file\x27s data is shown and said so, "Back to live" returns', { tag: ['@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
        const page = await onFile(browser);
        await expect(page.getByText('Fernando Mendoza').first()).toBeVisible({ timeout: 60_000 });
        await banner(page).getByRole('button', { name: 'Back to live' }).click();
        await expect(banner(page)).toHaveCount(0, { timeout: 60_000 });
        await loaded(page);
        await expect(page.getByText('Renamed Since').first()).toBeVisible({ timeout: 60_000 });
    });
    test('bad: a reload stays on the file and still says so', { tag: ['@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
        const page = await onFile(browser);
        await page.reload();
        await loaded(page);
        await expect(banner(page)).toBeVisible({ timeout: 60_000 });
        await expect(page.getByText('Fernando Mendoza').first()).toBeVisible({ timeout: 60_000 });
    });
    test('bad: nothing of the file reaches the database', { tag: ['@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
        await onFile(browser);
        const names = Object.values(await collection('players')).map(p => p.n);
        expect(names).toContain('Renamed Since');
        expect(names).not.toContain('Fernando Mendoza');
    });
});

/* SPEC §7: a file is reviewed first; what is missing is ticked, what differs is not. */
test.describe('M12a an expert restores their own work', () => {
    async function withBoard(browser) {
        await put('settings/show', { s: await season() });
        const it = await open(browser, { view: 'scouting', email: ME });
        const mine = async () => Object.entries(await collection('boards')).filter(([, b]) => b.o === it.uid && !b.x).map(([id]) => id);
        await expect(it.page.locator('.sg-row').first()).toBeVisible({ timeout: 45_000 });
        const had = await mine();
        await more(it.page, 'Copy this board');
        await it.page.getByLabel('Board Name').fill('Work');
        await it.page.getByRole('button', { name: 'Create Board', exact: true }).click();
        await expect(it.page.locator('.new-board')).toHaveCount(0, { timeout: 30_000 });
        await expect.poll(async () => (await mine()).filter(id => !had.includes(id)).length, { timeout: 30_000 }).toBe(1);
        const board = (await mine()).find(id => !had.includes(id));
        const path = `boards/${board}/entries`;
        await expect.poll(async () => Object.keys(await collection(path)).length, { timeout: 30_000 }).toBeGreaterThan(1);
        await it.page.waitForTimeout(3000);
        const file = await exported(it.page);
        const [[one, first], [two, second]] = Object.entries(await collection(path));
        return { ...it, file, path, one, first, two, second };
    }
    const reopened = async (page, file) => {
        await page.reload();
        await loaded(page, ME);
        await offered(page, file);
    };
    const line = (page, what) => list(page).getByRole('checkbox', { name: new RegExp(`Work's board 2026: 1 ${what}|board 2026: 1 ${what}`) }).first();

    test('happy: a lost entry comes back, and the same file again has nothing left to do', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
        const { page, file, path, one, first } = await withBoard(browser);
        await remove(`${path}/${one}`);
        await reopened(page, file);
        await expect(line(page, 'missing')).toBeChecked();
        await restore(page).click();
        await expect(said(page)).toContainText('Restored:', { timeout: 90_000 });
        await expect.poll(async () => (await doc(`${path}/${one}`))?.r).toBe(first.r);
        await reopened(page, file);
        await expect(list(page)).toContainText('The database holds everything in this file');
    });
    test('bad: what was changed since is kept unless ticked', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
        const { page, file, path, one, two, second } = await withBoard(browser);
        await put(`${path}/${two}`, { ...second, r: 7 });
        await remove(`${path}/${one}`);
        await reopened(page, file);
        await expect(line(page, 'different')).not.toBeChecked();
        await restore(page).click();
        await expect(said(page)).toContainText('Restored:', { timeout: 90_000 });
        expect((await doc(`${path}/${two}`)).r).toBe(7);
    });
    test('bad: what was made after the file is not deleted', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
        const { page, file, path, one, first } = await withBoard(browser);
        await put(`${path}/p_added_since`, { ...first });
        await remove(`${path}/${one}`);
        await reopened(page, file);
        await restore(page).click();
        await expect(said(page)).toContainText('Restored:', { timeout: 90_000 });
        expect(await doc(`${path}/p_added_since`)).toBeTruthy();
    });
    for (const [what, damage] of [
        ['a cut-off file', text => text.slice(0, text.length / 2)],
        ['a file of a newer version', text => JSON.stringify({ ...JSON.parse(text), version: 99 })],
    ]) {
        test(`bad: ${what} is refused and says why, nothing written`, { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
            const { page, file, path, one } = await withBoard(browser);
            const broken = test.info().outputPath('broken.json');
            writeFileSync(broken, damage(readFileSync(file, 'utf8')));
            await remove(`${path}/${one}`);
            await page.reload();
            await loaded(page, ME);
            await importBackup(page, broken);
            const confirm = page.locator('.modal-content', { hasText: 'Import backup?' });
            await confirm.getByRole('button', { name: /Replace everything|Import settings/ }).click();
            await expect(page.locator('.app-toast')).toContainText(/Not a|newer|could not|damaged/i, { timeout: 30_000 });
            expect(await doc(`${path}/${one}`) ?? null).toBeNull();
        });
    }
});

test.describe('M12 what a restore must not do', () => {
    test('bad: the connection goes in the middle, what is not written is named, the same file finishes', { tag: ['@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
        const { page } = await signedIn(browser, BOSS);
        const file = await exported(page);
        const entry = await sharedEntry();
        const [id, player] = Object.entries(await collection('players')).find(([, p]) => p.n === 'Fernando Mendoza');
        await remove(entry.path);
        await remove(`players/${id}`);
        await page.reload();
        await loaded(page, BOSS);
        await offered(page, file);
        // The first write goes through, nothing after it.
        let writes = 0;
        await page.route(/(Write|commit)/i, route => ((writes += 1) > 1 ? route.abort() : route.continue()));
        await restore(page).click();
        await expect(said(page)).toContainText(/Not restored|No answer for/, { timeout: 180_000 });
        await page.unroute(/(Write|commit)/i);
        await page.reload();
        await loaded(page, BOSS);
        await offered(page, file);
        if (await restore(page).isEnabled()) {
            await restore(page).click();
            await expect(said(page)).toContainText('Restored:', { timeout: 90_000 });
        }
        await expect.poll(async () => (await doc(`players/${id}`))?.n).toBe(player.n);
        await expect.poll(async () => (await doc(entry.path))?.r).toBe(entry.was.r);
    });

    /* SPEC §6: removing somebody is deliberate; an old file must not undo it unasked. */
    test('bad: a removed expert is not brought back with the rest', { tag: ['@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
        const email = 'gone@example.com';
        await put(`email2author/${email}`, { invitedBy: BOSS, invitedAt: new Date().toISOString() });
        await put(`admins/${email}`, { addedBy: BOSS });
        const { page } = await signedIn(browser, BOSS);
        const file = await exported(page);
        const entry = await sharedEntry();
        await remove(`email2author/${email}`);
        await remove(`admins/${email}`);
        await remove(entry.path);
        await page.reload();
        await loaded(page, BOSS);
        await offered(page, file);
        await expect(list(page).getByRole('checkbox', { name: `Invite ${email}` })).not.toBeChecked();
        await expect(list(page).getByRole('checkbox', { name: `Admin rights of ${email}` })).not.toBeChecked();
        await restore(page).click();
        await expect(said(page)).toContainText('Restored:', { timeout: 90_000 });
        await expect.poll(async () => !!await doc(entry.path)).toBe(true);
        expect(await doc(`email2author/${email}`) ?? null).toBeNull();
        expect(await doc(`admins/${email}`) ?? null).toBeNull();
    });

    test('bad: what belongs to a season one has left says "open 2026 first" and is not written', { tag: ['@SPECS:seasons', '@GUIDE:seasons', '@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
        const { page } = await signedIn(browser, BOSS);
        const file = await exported(page);
        const entry = await sharedEntry();
        await openSeasons(page);
        await page.locator('#season-year').fill('2031');
        await reloads(page, BOSS, () => page.getByRole('button', { name: /Roll over/i }).click());
        await page.waitForTimeout(3000);
        await remove(entry.path);
        await page.reload();
        await loaded(page, BOSS);
        await offered(page, file);
        await expect(list(page)).toContainText('open 2026 first');
        for (const box of await list(page).locator('label', { hasText: 'open 2026 first' }).locator('input').all()) {
            await expect(box).toBeDisabled();
        }
        if (await restore(page).isEnabled()) {
            await restore(page).click();
            await expect(said(page)).toBeVisible({ timeout: 90_000 });
        }
        expect(await doc(entry.path) ?? null).toBeNull();
    });
});
