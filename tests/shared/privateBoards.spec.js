import { collection, patch } from './emulator.mjs';
import { test, expect, open } from './harness';
import { boardOption } from '../support/header';

/** A private board is not listed for anybody but its owner, and the others still load. */
test('a private board is shown to its owner and to nobody else', async ({ browser }) => {
    const [ryan] = Object.entries(await collection('boards')).find(([, b]) => b.g === 'ryan');
    const button = boardOption;
    const { page: owner, uid } = await open(browser, { view: 'scouting', email: 'owner@example.com' });
    await expect(button(owner, 'Ryan')).toHaveCount(1, { timeout: 30_000 });
    await patch(`boards/${ryan}`, { o: uid, v: 'private' });
    // His page is loaded anew, so the board has to come through a query of his own.
    await owner.reload();
    await expect(button(owner, 'Ryan')).toHaveCount(1, { timeout: 30_000 });

    const { page: viewer } = await open(browser, { view: 'scouting' });
    await expect(button(viewer, 'Dan')).toHaveCount(1, { timeout: 30_000 });
    await expect(button(viewer, 'Ryan')).toHaveCount(0);

    const { page: other } = await open(browser, { view: 'scouting', email: 'other@example.com' });
    await expect(button(other, 'Consensus')).toHaveCount(1, { timeout: 30_000 });
    await expect(button(other, 'Ryan')).toHaveCount(0);
});
