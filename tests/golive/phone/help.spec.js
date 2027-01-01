/** Help on a phone: the topics are a drop-down there. */
import { test, expect, open } from '../../shared/harness';
import { more } from '../../support/header';

const T = (...g) => g.flatMap(x => [`@SPECS:${x}`, `@GUIDE:${x}`]);
const dialog = page => page.getByRole('dialog', { name: 'Help' });
const pick = page => dialog(page).getByRole('combobox', { name: 'Help topic' });
const title = page => dialog(page).locator('.help-body h1');

async function help(browser) {
    const { page } = await open(browser, { view: 'draft' });
    await more(page, 'Help');
    await expect(pick(page)).toBeVisible({ timeout: 30_000 });
    return page;
}

test.describe('G12 choose a help topic on a phone', () => {
    test('happy: every topic chosen is the one shown', { tag: T('navigation', 'phone') }, async ({ browser }) => {
        const page = await help(browser);
        const topics = await pick(page).locator('option').evaluateAll(o => o.map(x => [x.value, x.textContent]));
        expect(topics.length).toBeGreaterThan(2);
        for (const [value, name] of topics) {
            await pick(page).selectOption(value);
            await expect(title(page)).toHaveText(name);
        }
    });
    test('bad: choosing leaves the screen behind as it was', { tag: T('navigation', 'phone') }, async ({ browser }) => {
        const page = await help(browser);
        const view = new URL(page.url()).searchParams.get('view');
        await pick(page).selectOption({ index: 1 });
        expect(new URL(page.url()).searchParams.get('view')).toBe(view);
        await expect(dialog(page)).toBeVisible();
    });
    test('bad: closed after choosing, Help opens on a topic again', { tag: T('navigation', 'phone') }, async ({ browser }) => {
        const page = await help(browser);
        await pick(page).selectOption({ index: 2 });
        await dialog(page).getByRole('button', { name: 'Close' }).click();
        await more(page, 'Help');
        await expect(title(page)).toBeVisible();
    });
});
