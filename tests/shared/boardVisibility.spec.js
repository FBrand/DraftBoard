import { collection, patch } from './emulator.mjs';
import { test, expect, offline } from './harness';

/** Scouting, Draft, UDFA and the player card are views of the same boards. */
test('a viewer is offered a private board nowhere', async ({ page }) => {
    await offline(page.context());
    const [ryan] = Object.entries(await collection('boards')).find(([, b]) => b.g === 'ryan');
    await patch(`boards/${ryan}`, { v: 'private' });
    for (const view of ['scouting', 'draft', 'udfa']) {
        await page.goto(`/?view=${view}&board=ryan`, { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('button', { name: 'Consensus', exact: true }).first()).toBeVisible({ timeout: 60_000 });
        await expect(page.getByRole('button', { name: 'Dan', exact: true }).first()).toBeVisible();
        await expect(page.getByRole('button', { name: 'Ryan', exact: true })).toHaveCount(0);
    }
    await page.goto('/?view=draft', { waitUntil: 'domcontentloaded' });
    await page.locator('.center-board-container .player-card').first().click({ button: 'right', timeout: 60_000 });
    const card = page.locator('.scouting-modal-box');
    const seen = new Set();
    for (let i = 0; i < 4; i += 1) {
        seen.add((await card.locator('.scouting-board-pager span').innerText()).toUpperCase());
        await card.getByRole('button', { name: 'Next board' }).click();
    }
    expect([...seen].sort()).toEqual(["CONSENSUS'S EVALUATION", "DAN'S EVALUATION"]);
});
