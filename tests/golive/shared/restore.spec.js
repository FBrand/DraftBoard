/** Backup import on the shared build: rows M12b, M12d and M13d. */
import { collection, doc, put, remove } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';
import { downloadBackup, importBackup } from '../../support/header';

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

    test('happy: what is missing is ticked and comes back', async ({ browser }) => {
        const { page, path, was } = await lost(browser, BOSS);
        await expect(line(page)).toBeChecked();
        await restore(page).click();
        await expect(said(page)).toContainText('Restored:', { timeout: 90_000 });
        await expect.poll(async () => (await doc(path))?.r).toBe(was.r);
    });
    test('bad: somebody who is no admin is not offered it', async ({ browser }) => {
        const { page, path } = await lost(browser, ME);
        await expect(list(page)).toContainText(/database holds everything|Never restored|only an admin/);
        await expect(line(page)).toHaveCount(0);
        expect(await doc(path) ?? null).toBeNull();
    });
    /* The window's own words; the file holds an entry the database does not. */
    test('bad: it does not claim the database holds everything while an entry is gone', async ({ browser }) => {
        const { page } = await lost(browser, ME);
        await expect(list(page)).not.toContainText('The database holds everything in this file');
    });
    test('bad: closed, nothing is written', async ({ browser }) => {
        const { page, path } = await lost(browser, BOSS);
        await list(page).getByRole('button', { name: 'Close' }).click();
        await expect(list(page)).toHaveCount(0);
        await page.waitForTimeout(3000);
        expect(await doc(path) ?? null).toBeNull();
    });
    test('bad: what changed since is not put back unasked', async ({ browser }) => {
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
        return it;
    }
    test('happy: it is read and listed before anything is written', async ({ browser }) => {
        const { page } = await theirs(browser);
        await expect(list(page)).toContainText('Never restored');
        expect(await doc('boards/b_theirs') ?? null).toBeNull();
    });
    test('bad: their private board cannot be brought in under another name', async ({ browser }) => {
        const { page } = await theirs(browser);
        const line = list(page).getByRole('checkbox', { name: /Theirs/ });
        for (const box of await line.all()) await expect(box).toBeDisabled();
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
    test('happy: the file\x27s data is shown and said so, "Back to live" returns', async ({ browser }) => {
        const page = await onFile(browser);
        await expect(page.getByText('Fernando Mendoza').first()).toBeVisible({ timeout: 60_000 });
        await banner(page).getByRole('button', { name: 'Back to live' }).click();
        await expect(banner(page)).toHaveCount(0, { timeout: 60_000 });
        await loaded(page);
        await expect(page.getByText('Renamed Since').first()).toBeVisible({ timeout: 60_000 });
    });
    test('bad: a reload stays on the file and still says so', async ({ browser }) => {
        const page = await onFile(browser);
        await page.reload();
        await loaded(page);
        await expect(banner(page)).toBeVisible({ timeout: 60_000 });
        await expect(page.getByText('Fernando Mendoza').first()).toBeVisible({ timeout: 60_000 });
    });
    test('bad: nothing of the file reaches the database', async ({ browser }) => {
        await onFile(browser);
        const names = Object.values(await collection('players')).map(p => p.n);
        expect(names).toContain('Renamed Since');
        expect(names).not.toContain('Fernando Mendoza');
    });
});
