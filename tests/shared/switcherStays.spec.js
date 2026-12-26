import { test, expect } from './harness';
import { settled, tab } from '../support/viewer';

// "Roster/FA viewing official while not maintaining it makes switcher jump tp the right."
// Needs the full suite's three servers.
const BUILDS = {
    shared: null,
    local: `http://localhost:${process.env.PORT ?? 4183}`,
    csv: `http://localhost:${process.env.CSV_PORT ?? 4185}`,
};

test('the switcher stays where it is from one\x27s own chart to the official one', async ({ browser }) => {
    test.setTimeout(180_000);
    for (const [build, base] of Object.entries(BUILDS)) {
        const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, ...(base ? { baseURL: base } : {}) });
        const page = await context.newPage();
        await page.goto('/?view=roster');
        await settled(page);
        for (const [view, kind] of [['roster', 'roster'], ['fa', 'free agency']]) {
            await tab(page, view);
            const switcher = page.getByRole('group', { name: `Whose ${kind}`, exact: true });
            const official = switcher.getByRole('button', { name: 'Official', exact: true });
            await expect(official).toBeVisible({ timeout: 30_000 });
            const at = async () => { const { x, y } = await switcher.boundingBox(); return { x, y }; };
            const own = await at();
            await official.click();
            await expect(page.locator('.official-bar-state')).toContainText('cannot be changed here', { timeout: 30_000 });
            expect(await at(), `${build}, ${kind}`).toEqual(own);
        }
        await context.close();
    }
});
