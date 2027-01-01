/** The zoom buttons of a phone: roster, free agency and the draft board. Nothing else has them. */
import { collection, put } from '../../shared/emulator.mjs';
import { test, expect, open } from '../../shared/harness';

const ME = 'second@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const T = (...g) => g.flatMap(x => [`@SPECS:${x}`, `@GUIDE:${x}`]);
const kept = async () => JSON.stringify(await Promise.all([collection('boards'), collection('players')]));

for (const [id, view, ctrl, least, groups] of [
    ['F10', 'roster', '.roster-zoom-ctrl', 50, ['chart-rows', 'phone']],
    ['F11', 'fa', '.roster-zoom-ctrl', 50, ['chart-rows', 'phone']],
    ['D18', 'draft', '.board-zoom', 30, ['draft', 'phone']],
]) {
    test.describe(`${id} zoom on ${view}`, () => {
        async function screen(browser) {
            await put('settings/show', { s: await season() });
            const { page } = await open(browser, { view, email: ME });
            await page.waitForTimeout(4000);
            const box = page.locator(ctrl);
            await expect(box).toBeVisible();
            return {
                page, out: box.getByRole('button', { name: /Zoom out|−/ }), in_: box.getByRole('button', { name: /Zoom in|\+/ }),
                shown: box.locator('.rv-zoom-label'),
            };
        }
        test('happy: out makes it smaller, in brings it back', { tag: T(...groups) }, async ({ browser }) => {
            const s = await screen(browser);
            await s.out.tap();
            await expect(s.shown).toHaveText('90%');
            await s.in_.tap();
            await expect(s.shown).toHaveText('100%');
        });
        test(`bad: it stops at ${least}% and at 100%`, { tag: T(...groups) }, async ({ browser }) => {
            const s = await screen(browser);
            await s.in_.tap();
            await expect(s.shown).toHaveText('100%');
            for (let i = 0; i < 12; i += 1) await s.out.tap();
            await expect(s.shown).toHaveText(`${least}%`);
        });
        test('bad: zooming writes nothing', { tag: T(...groups) }, async ({ browser }) => {
            const s = await screen(browser);
            const before = await kept();
            await s.out.tap();
            await s.page.waitForTimeout(2000);
            expect(await kept()).toBe(before);
        });
    });
}
