import { test, expect } from '@playwright/test';
import { openWarm } from './helpers';
import { inStore } from '../support/kept';

/** A full-session file from before ids is reviewed, and comes back with them. */
// Until the backup reads files of the old local layout.
test.fixme('an old session file asks who is meant and stores his id', async ({ page }) => {
    await openWarm(page, 'roster');
    await page.waitForSelector('.rv-slot-name', { timeout: 30_000 });

    // Today's storage with one slot's id taken out, which is what an old file holds.
    const { text, key, name, id } = await inStore(page, () => {
        const data = Object.fromEntries(Object.keys(localStorage)
            .filter(k => k.startsWith('db_')).map(k => [k, localStorage.getItem(k)]));
        const rows = Object.keys(data).find(k => /\/charts\/rosterState\/.*rows$/.test(k));
        const docs = JSON.parse(data[rows]);
        const slot = Object.values(docs).flatMap(d => d.s).find(s => s?.i && s.n);
        const held = slot.i;
        delete slot.i;
        data[rows] = JSON.stringify(docs);
        return {
            key: rows, name: slot.n, id: held,
            text: JSON.stringify({ format: 'draftboard-session', version: 1, data }),
        };
    });

    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.locator('input[type="file"][accept=".json"]')
        .setInputFiles({ name: 'old.json', mimeType: 'application/json', buffer: Buffer.from(text) });

    const modal = page.locator('.modal-content.add-prospects');
    await expect(modal).toContainText('Import full session?');
    await expect(modal.locator('.ap-item')).toHaveCount(1);
    const choice = modal.getByRole('option', { name: new RegExp(name) }).first();
    if (await choice.isEnabled()) await choice.click();
    await Promise.all([
        page.waitForEvent('load'),
        modal.getByRole('button', { name: 'Import', exact: true }).click(),
    ]);

    await expect.poll(() => inStore(page, ([k, n]) => Object.values(JSON.parse(localStorage.getItem(k) ?? '{}'))
        .flatMap(d => d.s).find(s => s?.n === n)?.i, [key, name])).toBe(id);
});
