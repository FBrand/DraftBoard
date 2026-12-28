import { collection } from './emulator.mjs';
import { test, expect, open, loaded } from './harness';
import { switcher } from '../support/header';

/** Roster and free agency: yours, official, and whoever else lets you look (SPEC §6). */
// X (L): stays until there is a backend with a sign-in and no database.
test('an expert looks at another\'s roster, read-only, until that one is made private', async ({ browser }) => {
    const [season] = Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026);
    const whose = page => switcher(page, 'Whose roster');
    const choices = page => whose(page).locator('.switcher-btn');
    const theirs = page => choices(page).nth(2);
    const showingOwn = page => expect(whose(page).locator('.switcher-btn.active')).toHaveText('Yours', { timeout: 30_000 });

    const { page: first, uid } = await open(browser, { view: 'roster', email: 'first@example.com' });
    await expect(first.locator('.rv-pos-ctrl').first()).toBeVisible({ timeout: 30_000 });
    // The first change makes the chart this expert's own, and lists it.
    await first.locator('.rv-pos-ctrl button', { hasText: '+' }).first().click();
    await expect.poll(async () => (await collection(`seasons/${season}/chart_access`))[`rosterState_${uid}`]?.v,
        { timeout: 30_000 }).toBe('expert');

    const { page: second } = await open(browser, { view: 'roster', email: 'second@example.com' });
    await expect(choices(second)).toHaveCount(3, { timeout: 30_000 });
    await theirs(second).click();
    await expect(second.locator('.official-bar')).toContainText('cannot be changed here', { timeout: 30_000 });
    await expect(second.locator('.rv-slot.filled').first()).toBeVisible();
    await expect(second.locator('.rv-pos-ctrl')).toHaveCount(0);
    await expect(second.getByRole('button', { name: /Add Position|Sign Player/ })).toHaveCount(0);

    // A visitor is offered nothing of it until it is for everyone.
    const { page: visitor } = await open(browser, { view: 'roster' });
    await expect(choices(visitor)).toHaveCount(2, { timeout: 30_000 });

    const who = first.getByRole('combobox', { name: 'Who can see your roster' });
    await who.selectOption('public');
    await expect(choices(visitor)).toHaveCount(3, { timeout: 30_000 });
    await theirs(visitor).click();
    await expect(visitor.locator('.rv-slot.filled').first()).toBeVisible({ timeout: 30_000 });

    await who.selectOption('private');
    await expect.poll(async () => (await collection(`seasons/${season}/chart_access`))[`rosterState_${uid}`]?.v).toBe('private');
    // Whoever was looking is back on their own, without an error.
    await showingOwn(second);
    await expect(choices(second)).toHaveCount(2);
    await expect(second.locator('.app-toast')).toHaveCount(0);
    await second.reload();
    await loaded(second, 'second@example.com');
    await expect(choices(second)).toHaveCount(2, { timeout: 30_000 });
});
