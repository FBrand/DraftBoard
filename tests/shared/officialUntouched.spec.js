import { collectionGroup } from './emulator.mjs';
import { test, expect, open } from './harness';
import { inStore } from '../support/kept';

/** Looking at the official chart must not make a copy of it: a copy no longer follows it. */
const ownCharts = page => inStore(page, () => Object.keys(JSON.parse(localStorage.getItem('db_own_firebase_v1') ?? '{}').mine ?? {})
    .filter(k => k.includes('/charts/')));

for (const email of ['looking@example.com']) {
    for (const view of ['roster', 'fa']) {
        // X (R): stays until unit tests can draw components; its fault sits in the drawing.
        test(`${view}: an expert who only looks keeps following the official one`, async ({ browser }) => {
            const { page, uid } = await open(browser, { view, email });
            await expect(page.locator('.rv-slot-name').first()).toBeVisible({ timeout: 30_000 });
            await page.waitForTimeout(2500);

            expect(await ownCharts(page)).toEqual([]);
            expect((await collectionGroup('rows')).filter(r => r.path.includes(uid))).toEqual([]);
            await expect(page.locator('.official-bar-state')).toContainText('Showing the official');
        });
    }
}
