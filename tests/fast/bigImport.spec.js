import { test } from '@playwright/test';
import { expect, openWarm } from './helpers';

/** A board file is a whole class. Its review has to stay usable: a key pressed is a letter shown. */
test('scouting: typing in the review of 300 players does not stall', async ({ page }) => {
    test.setTimeout(120_000);
    await openWarm(page, 'scouting', { full: true });
    await page.getByRole('button', { name: '+ Add Players' }).click();
    const modal = page.locator('.add-prospects');
    const positions = ['QB', 'WR', 'CB', 'EDGE', 'OT', 'DL.3T'];
    const rows = Array.from({ length: 300 }, (_, i) => `Bulkname ${i}xq,${positions[i % 6]},Somewhere ${i % 40},${1 + Math.floor(i / 43)}`);
    await modal.locator('input[type=file]').setInputFiles({
        name: 'class.csv', mimeType: 'text/csv', buffer: Buffer.from(['name,position,school,round', ...rows].join('\n')),
    });
    await expect(modal.getByRole('button', { name: 'Add 300 to board' })).toBeEnabled({ timeout: 60_000 });

    const name = modal.getByLabel('Player Name').first();
    await name.click();
    // Keys go to the focused field: looking it up by label on each key would be timing the test.
    await name.press('End');
    const took = [];
    for (const letter of 'abcde') {
        const from = Date.now();
        await page.keyboard.press(letter);
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => setTimeout(done))));
        took.push(Date.now() - from);
    }
    // Far above what a person accepts, so that only a real stall fails on a busy machine.
    expect(took.sort((a, b) => a - b)[2], `milliseconds per key: ${took}`).toBeLessThan(700);
});
