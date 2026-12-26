import { test, expect } from '@playwright/test';
import { openWarm } from './helpers';
import { draftAlone, ownPicks } from '../support/ownDraft';
import { inStore } from '../support/kept';
import { reloading } from '../support/viewer';

const records = page => inStore(page, () => Object.entries(JSON.parse(localStorage.getItem('db_players')))
    .map(([id, p]) => ({ id, ...p })));

test('loading picks keeps a name nobody has seen', async ({ page }) => {
    await openWarm(page, 'draft');
    await draftAlone(page);
    const csv = 'overall,player,position,team\n1,Zebulon Quarrie,QB,LV\n';
    await page.locator('input[type="file"][accept=".csv"]')
        .setInputFiles({ name: 'picks.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await page.locator('.modal-content.add-prospects').getByRole('button', { name: 'Import', exact: true }).click();

    await expect.poll(async () => (await ownPicks(page)).find(p => p.name === 'Zebulon Quarrie')?.pickNumber,
        { timeout: 20_000 }).toBe(1);
    expect((await records(page)).filter(p => p.n === 'Zebulon Quarrie')).toHaveLength(1);
});

test('folding a duplicate shows one player and keeps the record that points at him', async ({ page }) => {
    await openWarm(page, 'roster');
    await page.waitForSelector('.rv-slot-name', { timeout: 30_000 });
    const [kept, other] = await page.locator('.rv-slot-name').allInnerTexts();

    await page.locator('.rv-slot-name').first().click();
    const card = page.locator('.scouting-modal-box');
    await card.getByRole('button', { name: 'Edit name, position and school' }).click();
    await card.getByLabel('Fold a duplicate into this player').fill(other);
    await card.getByRole('button', { name: new RegExp(`^${other}`) }).first().click();
    await reloading(page, () => page.getByRole('button', { name: 'Merge', exact: true }).click());
    await page.waitForSelector('.rv-slot-name', { timeout: 45_000 });

    const all = await records(page);
    const keptRecord = all.find(p => p.n === kept);
    expect(all.find(p => p.n === other).g).toBe(keptRecord.id);
});
