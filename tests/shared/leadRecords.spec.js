import { collection, put, putAll } from './emulator.mjs';
import { test, expect, open, pick } from './harness';
import { more } from '../support/header';

/** Only the lead writes picks onto the players, so what each change of theirs does to them is checked here. */
// X (R): stays until unit tests can draw components; its fault sits in the drawing.
test('the lead\x27s pick, swap, undo, loaded file and reset reach the player records', async ({ browser }) => {
    test.setTimeout(180_000);
    const [season] = Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026);
    await put('settings/show', { s: season });
    await putAll(Object.entries(await collection('players')).filter(([, p]) => p.y === 2026)
        .map(([id, p]) => [`players/${id}`,
            Object.fromEntries(Object.entries(p).filter(([k]) => !['y', 'k', 't', 'u', 'd'].includes(k)))]));
    await put(`draft_state/${season}`, { value: { currentPick: 1, ourPicksLeft: [9, 29], remotePicks: [] } });
    const taken = async () => Object.values(await collection('players')).filter(p => p.y === 2026 && p.k != null)
        .map(p => `${p.k} ${p.n}`).sort();
    const records = names => expect.poll(taken, { timeout: 30_000 }).toEqual(names);

    const { page } = await open(browser, { email: 'lead@example.com' });
    await more(page, 'Run official Draft');
    const first = (await page.locator('.left-panel .player-card:not(.drafted) .player-name').nth(1).innerText()).trim();
    await pick(page);
    await records([`1 ${first}`]);

    await page.getByRole('button', { name: 'Swap the player at pick 1', exact: true }).click();
    await page.getByPlaceholder('e.g. John Doe').fill('Swapped Inman');
    await page.getByPlaceholder('e.g. LB').fill('QB');
    await page.getByRole('button', { name: 'Swap', exact: true }).click();
    await records(['1 Swapped Inman']);

    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await records([`1 ${first}`]);

    const id = async name => Object.entries(await collection('players')).find(([, p]) => p.n === name)[0];
    const file = ['id,name,overall,team', `${await id('Fernando Mendoza')},Fernando Mendoza,1,LV`,
        `${await id('Swapped Inman')},Swapped Inman,2,NYJ`].join('\n');
    const chooser = page.waitForEvent('filechooser');
    await more(page, /Load Picks/);
    await (await chooser).setFiles({ name: 'picks.csv', mimeType: 'text/csv', buffer: Buffer.from(file) });
    await page.locator('.modal-content.add-prospects').getByRole('button', { name: 'Import', exact: true }).click();
    await records(['1 Fernando Mendoza', '2 Swapped Inman']);

    await more(page, /Reset Draft/);
    await page.getByLabel('Back up first').uncheck();
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await records([]);
});
