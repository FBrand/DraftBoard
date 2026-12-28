import { collection, patch, putAll } from './emulator.mjs';
import { test, expect, open } from './harness';

/** A tag another expert set is there when the board is opened again, without a reload. */
// X (L), a viewer's live view: stays until there is a backend with live data and no database.
test('a tag set elsewhere shows on the draft board the next time it is opened', async ({ browser }) => {
    const players = Object.entries(await collection('players')).filter(([, p]) => p.y === 2026);
    // Nobody taken yet, so every card is on the board.
    await putAll(players.map(([id, p]) => [`players/${id}`,
        Object.fromEntries(Object.entries(p).filter(([k]) => !['k', 't', 'u', 'd'].includes(k)))]));
    const [boardId] = Object.entries(await collection('boards')).find(([, b]) => b.g === 'consensus');
    const entries = await collection(`boards/${boardId}/entries`);
    const [playerId, player] = players.find(([id]) => entries[id] && !entries[id].g && entries[id].r === 1);

    const { page } = await open(browser);
    const card = page.locator('.center-board-container .player-card', { hasText: player.n.split(' ').at(-1) }).first();
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card.locator('.tag-injury')).toHaveCount(0);

    await page.locator('.view-tabbar button', { hasText: 'UDFA' }).click();
    await patch(`boards/${boardId}/entries/${playerId}`, { g: 'injury' });
    await patch(`boards/${boardId}`, { u: Date.now() });
    await page.waitForTimeout(1500);
    await page.locator('.view-tabbar button', { hasText: 'Draft Board' }).click();

    await expect(card.locator('.tag-injury')).toHaveCount(1, { timeout: 15_000 });
});
