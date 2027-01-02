/**
 * The real emergency: the database has lost everything but who may sign in. Rows M12 and M13 of
 * tests/golive/INVENTORY.md. The admin restores, then each expert, and what was there is there.
 */
import { collection, collectionGroup, doc, put, remove } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';
import { addSpot } from '../../support/fileExtras';
import { downloadBackup, importBackup } from '../../support/header';

const BOSS = 'boss@example.com';
const ME = 'second@example.com';
const TOP = ['seasons', 'players', 'boards', 'draft_state', 'settings'];
const BELOW = ['entries', 'rows', 'bands', 'setup', 'stages', 'prospect_hidden', 'remarks'];
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const list = page => page.locator('.restore-dialog');
const restore = page => list(page).getByRole('button', { name: 'Restore ticked' });
const said = page => page.getByText(/^Restored:|^Not restored:/);

/** Everything but the accounts: path to document. */
async function everything() {
    const all = {};
    for (const name of TOP) {
        Object.entries(await collection(name)).forEach(([id, fields]) => { all[`${name}/${id}`] = fields; });
    }
    for (const group of BELOW) {
        for (const { path, fields } of await collectionGroup(group)) all[path] = fields;
    }
    return all;
}
async function lose(all) {
    const paths = Object.keys(all);
    for (let i = 0; i < paths.length; i += 20) await Promise.all(paths.slice(i, i + 20).map(remove));
    expect(Object.keys(await everything())).toEqual([]);
}
async function importing(page, email, file) {
    await page.reload();
    await loaded(page, email);
    await importBackup(page, file);
    await expect(restore(page)).toBeVisible({ timeout: 90_000 });
    await expect(list(page)).not.toContainText('Comparing', { timeout: 90_000 });
}
async function restored(page) {
    if (!await restore(page).isEnabled()) return;
    await restore(page).click();
    await expect(said(page)).toBeVisible({ timeout: 180_000 });
}

test('M12 happy: the database lost everything, the admin and then the expert restore it', { tag: ['@SPECS:backup', '@GUIDE:backup'] }, async ({ browser }) => {
    test.setTimeout(15 * 60_000);
    await put('settings/show', { s: await season() });
    await put(`admins/${BOSS}`, { addedBy: 'test-harness' });
    const expert = await open(browser, { view: 'roster', email: ME });
    await addSpot(expert.page);
    await expect.poll(async () => (await collectionGroup('rows')).some(r => r.path.includes(expert.uid)), { timeout: 30_000 }).toBe(true);
    await expert.page.waitForTimeout(5000);
    const boss = await open(browser, { email: BOSS });

    const before = await everything();
    const bossFile = await downloadBackup(boss.page, test.info().outputPath('boss.json'));
    const myFile = await downloadBackup(expert.page, test.info().outputPath('expert.json'));
    await lose(before);

    await importing(boss.page, BOSS, bossFile);
    await restored(boss.page);
    const refused = await said(boss.page).allInnerTexts();
    expect.soft(refused.join(' '), 'what the admin was told').not.toContain('Not restored');
    await importing(expert.page, ME, myFile);
    await restored(expert.page);
    expect.soft((await said(expert.page).allInnerTexts()).join(' '), 'what the expert was told').not.toContain('Not restored');
    /* A second round: what waited for the first is offered now. */
    await importing(boss.page, BOSS, bossFile);
    await restored(boss.page);
    await boss.page.waitForTimeout(5000);

    const after = await everything();
    /* Remarks come back with their writer's own restore only; Dan and Ryan have never signed in. */
    const gone = Object.keys(before).filter(path => !(path in after) && !/\/remarks\/a_(dan|ryan)$/.test(path));
    expect.soft(gone, 'documents that did not come back').toEqual([]);
    const different = Object.keys(before).filter(path => path in after && !same(after[path], before[path]));
    expect.soft(different.map(p => ({ p, was: before[p], is: after[p] })).slice(0, 10), `documents that came back changed (${different.length})`).toEqual([]);
    expect(await doc(`settings/show`)).toBeTruthy();
});

/* A board's `u` is when it was last written: a restore is a write. */
const kept = ({ u, ...fields }) => Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== null));
const same = (is, was) => JSON.stringify(sorted(kept(is))) === JSON.stringify(sorted(kept(was)));
const sorted = v => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object'
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v);
