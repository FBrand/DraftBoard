/** Scouting's top bar fits a 1080p window, and its one Filter narrows the lists. */
import { collection, patch, put } from './emulator.mjs';
import { test, expect, open, loaded } from './harness';

const TAGS = { like: '★ Like', avoid: '❗ Avoid', monitor: '🔎 Monitor', injury: '✚ Injury' };

// X (L): stays until there is a backend with a sign-in and no database.
test('an expert\'s top bar fits a 1080p window, and Filter leaves the right players', async ({ browser }) => {
    test.setTimeout(240_000);
    const soft = expect.configure({ soft: true });
    // The long name of the screenshot, where the seed has "Dan".
    const [dan] = Object.entries(await collection('boards')).find(([, b]) => b.g === 'dan');
    await patch(`boards/${dan}`, { l: 'Will Keinerwissen' });
    const [ryan] = Object.entries(await collection('boards')).find(([, b]) => b.g === 'ryan');
    const ids = Object.keys(await collection(`boards/${ryan}/entries`));
    // One of each tag, the first of them unranked.
    await Promise.all(Object.keys(TAGS).map((tag, i) => (i ? patch : put)(`boards/${ryan}/entries/${ids[i]}`, { g: tag })));
    const { page, uid } = await open(browser, { view: 'scouting', email: 'fits@example.com' });
    const more = page.locator('.top-actions .app-menu-trigger');
    const measure = async (board) => {
        for (const width of [1920, 1880]) {
            await page.setViewportSize({ width, height: 960 });
            const bar = await page.locator('.top-panel').evaluate(el => ({
                over: el.scrollWidth - el.clientWidth,
                free: Math.round([...el.children].find(c => c.style.flexGrow === '1').getBoundingClientRect().width),
            }));
            // With room to spare, so that the next thing added to the bar is noticed here.
            soft(bar.over, `${board} at ${width}`).toBe(0);
            soft(bar.free, `${board} at ${width}`).toBeGreaterThan(300);
            await soft(more).toBeInViewport({ ratio: 1 });
        }
    };

    await expect(page.locator('.sg-row').first()).toBeVisible({ timeout: 60_000 });
    const field = page.locator('.board-switcher.maintained');
    await expect(field).toHaveText('Unmaintained');
    await expect(page.locator('.top-panel').getByRole('button', { name: /Maintain|Release/ })).toHaveCount(0);
    await expect(page.getByText('Ranking', { exact: true })).toBeVisible();
    await measure('unmaintained Consensus');
    await more.click();
    await expect(page.getByRole('menuitem').last()).toHaveText('Help');
    await page.getByRole('menuitem', { name: 'Maintain shared board' }).click();
    await expect(field).toHaveText('MAINTAINED BYYou', { timeout: 30_000 });
    await measure('maintained Consensus');
    await more.click();
    await page.getByRole('menuitem', { name: 'Release shared board' }).click();
    await expect(field).toHaveText('Unmaintained', { timeout: 30_000 });

    await patch(`boards/${ryan}`, { o: uid });
    await page.goto(`/?view=scouting&board=${ryan}`);
    await loaded(page, 'fits@example.com');
    await expect(page.getByLabel('Who can see this board')).toBeVisible({ timeout: 60_000 });
    await measure('own board');

    const rows = page.locator('.sg-row');
    const tagged = rows.locator('.sg-tag');
    await expect(tagged.first()).toBeVisible({ timeout: 30_000 });
    const all = await rows.count();
    const entries = Object.values(await collection(`boards/${ryan}/entries`));
    const filter = page.getByLabel('Filter', { exact: true });
    for (const [tag, label] of Object.entries(TAGS)) {
        await filter.selectOption({ label });
        const count = entries.filter(e => e.g === tag).length;
        await expect(rows, label).toHaveCount(count);
        expect(await tagged.allInnerTexts(), label).toEqual(Array(count).fill(label.split(' ')[0]));
    }
    await filter.selectOption({ label: 'Untagged' });
    await expect(rows).toHaveCount(all - entries.filter(e => e.g).length);
    await expect(tagged).toHaveCount(0);
    await filter.selectOption({ label: 'Unranked' });
    await expect.poll(async () => new Set(await rows.locator('.sg-rank').allInnerTexts())).toEqual(new Set(['???']));
    await filter.selectOption({ label: 'None' });
    await expect(rows).toHaveCount(all);
});
