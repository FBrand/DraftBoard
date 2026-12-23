import { test, expect } from '@playwright/test';
import { collection, emulatorUp } from './emulator.mjs';

const HOST = process.env.EMULATOR_HOST ?? '127.0.0.1:8080';
const setVisibility = (id, value) => fetch(
    `http://${HOST}/v1/projects/demo-draftboard/databases/(default)/documents/boards/${id}?updateMask.fieldPaths=v`,
    { method: 'PATCH', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify({ fields: { v: { stringValue: value } } }) },
);

/** Scouting, Draft, UDFA and the player card are views of the same boards. */
test('a viewer is offered a private board nowhere', async ({ page }) => {
    test.skip(!await emulatorUp(), 'Firestore emulator not running — npm run emulator');
    await page.route(/^https:\/\/(firestore|identitytoolkit|securetoken)\.googleapis\.com/, r => r.abort());
    const [ryan] = Object.entries(await collection('boards')).find(([, b]) => b.g === 'ryan');
    await setVisibility(ryan, 'private');
    try {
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
    } finally {
        await setVisibility(ryan, 'public');
    }
});
