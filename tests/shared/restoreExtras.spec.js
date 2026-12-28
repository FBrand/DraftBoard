import { collection, doc, remove } from './emulator.mjs';
import { test, expect, open } from './harness';
import { exported, manage } from '../support/files';
import { NAME, SAID, addSpot, remark } from '../support/fileExtras';
import { tab } from '../support/viewer';

test('expert: a deleted remark and free agency chart come back, a later remark is not overwritten unasked', async ({ browser }) => {
    test.setTimeout(240_000);
    const { page, uid } = await open(browser, { view: 'scouting', email: 'second@example.com' });
    const [id] = Object.entries(await collection('players')).find(([, p]) => p.n === NAME);
    const said = async () => JSON.stringify(await doc(`evaluations/${id}/remarks/${uid}`));
    await remark(page, SAID);
    await expect.poll(said).toContain(SAID);
    await tab(page, 'fa');
    await addSpot(page);
    const chart = `seasons/s_2026/charts/fa_state_v1/scopes/${uid}/rows`;
    await expect.poll(async () => Object.keys(await collection(chart)).length).toBeGreaterThan(0);
    const stored = await collection(chart);
    const file = await exported(page, 'expert');

    const offered = async () => {
        const chooser = page.waitForEvent('filechooser');
        await manage(page, 'Import Full Session…');
        await (await chooser).setFiles(file);
        const list = page.locator('.restore-dialog');
        await expect(list).toBeVisible({ timeout: 60_000 });
        await expect(list).not.toContainText('Comparing', { timeout: 90_000 });
        return list;
    };

    await tab(page, 'scouting');
    await remark(page, 'Said after the file');
    await expect.poll(said).toContain('after the file');
    let list = await offered();
    await expect(list.getByRole('checkbox', { name: /Your remarks: 1 different/ })).not.toBeChecked();
    await list.getByRole('button', { name: 'Close', exact: true }).click();
    expect(await said()).toContain('after the file');

    await remove(`evaluations/${id}/remarks/${uid}`);
    for (const key of Object.keys(stored)) await remove(`${chart}/${key}`);
    list = await offered();
    await expect(list.getByRole('checkbox', { name: /Your remarks: 1 missing/ })).toBeChecked();
    // Nobody has said who may see it, so it is theirs to tick (utils/restore.js).
    await list.getByRole('checkbox', { name: /Your free agency 2026, visible to experts: \d+ missing/ }).check();
    await list.getByRole('button', { name: 'Restore ticked' }).click();
    await expect(page.getByText(/^Restored:|^Not restored:/)).toBeVisible({ timeout: 90_000 });
    await expect(page.getByText(/^Not restored:/)).toHaveCount(0);
    expect(await said()).toContain(SAID);
    expect(await collection(chart)).toEqual(stored);
});
