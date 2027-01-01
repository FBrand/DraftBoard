/** Inside Help: the topics, the links in the text and the two ways to close it. */
import { test, expect, open } from '../../shared/harness';
import { more } from '../../support/header';

const dialog = page => page.getByRole('dialog', { name: 'Help' });
const topics = page => dialog(page).getByRole('navigation', { name: 'Help topics' }).getByRole('button');
const title = page => dialog(page).locator('.help-body h1');
const link = page => dialog(page).locator('.help-body a[href^="#"]').first();
const T = (...g) => g.flatMap(x => [`@SPECS:${x}`, `@GUIDE:${x}`]);

async function help(browser) {
    const { page } = await open(browser, { view: 'draft' });
    await page.setViewportSize({ width: 1400, height: 1000 });
    await more(page, 'Help');
    await expect(topics(page).first()).toBeVisible({ timeout: 30_000 });
    return page;
}

test.describe('G9 help topics', () => {
    test('happy: every topic opens and is marked as the one shown', { tag: T('navigation') }, async ({ browser }) => {
        const page = await help(browser);
        const count = await topics(page).count();
        expect(count).toBeGreaterThan(2);
        for (let i = 0; i < count; i += 1) {
            await topics(page).nth(i).click();
            await expect(title(page)).toHaveText(await topics(page).nth(i).innerText());
            await expect(topics(page).nth(i)).toHaveAttribute('aria-current', 'page');
        }
    });
    test('bad: the shown topic clicked again stays', { tag: T('navigation') }, async ({ browser }) => {
        const page = await help(browser);
        const was = await title(page).innerText();
        await dialog(page).locator('.help-nav button[aria-current="page"]').click();
        await expect(title(page)).toHaveText(was);
    });
    test('bad: closed and opened again it still shows a topic', { tag: T('navigation') }, async ({ browser }) => {
        const page = await help(browser);
        await topics(page).last().click();
        await dialog(page).getByRole('button', { name: 'Close' }).click();
        await more(page, 'Help');
        await expect(title(page)).toBeVisible();
    });
});

test.describe('G10 help links', () => {
    const withLink = async page => {
        const count = await topics(page).count();
        for (let i = 0; i < count; i += 1) {
            await topics(page).nth(i).click();
            if (await link(page).count()) return;
        }
        throw new Error('no topic has a link');
    };
    test('happy: every link in every topic leads to something on screen', { tag: T('navigation') }, async ({ browser }) => {
        const page = await help(browser);
        const count = await topics(page).count();
        const dead = [];
        for (let i = 0; i < count; i += 1) {
            await topics(page).nth(i).click();
            const hrefs = await dialog(page).locator('.help-body a[href^="#"]').evaluateAll(a => a.map(x => x.getAttribute('href')));
            for (const href of hrefs) {
                await topics(page).nth(i).click();
                await dialog(page).locator(`.help-body a[href="${href}"]`).first().click();
                /* A link to a whole topic goes to its top, which carries no id: the address names the topic. */
                const id = href.slice(1);
                if (id !== 'expert-help' && new URL(page.url()).searchParams.get('help') !== id
                    && !await dialog(page).locator(`#help-${id}`).count()) dead.push(href);
            }
        }
        expect(dead).toEqual([]);
    });
    test('bad: a link does not change the screen behind or close Help', { tag: T('navigation') }, async ({ browser }) => {
        const page = await help(browser);
        await withLink(page);
        const url = new URL(page.url()).searchParams.get('view');
        await link(page).click();
        await expect(dialog(page)).toBeVisible();
        expect(new URL(page.url()).searchParams.get('view')).toBe(url);
    });
    test('bad: a link leaves no #part in the address', { tag: T('navigation') }, async ({ browser }) => {
        const page = await help(browser);
        await withLink(page);
        await link(page).click();
        expect(new URL(page.url()).hash).toBe('');
    });
});

test.describe('G11 close Help', () => {
    test('happy: × closes it', { tag: T('navigation') }, async ({ browser }) => {
        const page = await help(browser);
        await dialog(page).locator('.close-button').click();
        await expect(dialog(page)).toHaveCount(0);
    });
    test('bad: a click on its text does not close it', { tag: T('navigation') }, async ({ browser }) => {
        const page = await help(browser);
        await title(page).click();
        await expect(dialog(page)).toBeVisible();
    });
    test('bad: closed by the ×, a reload does not bring it back', { tag: T('navigation') }, async ({ browser }) => {
        const page = await help(browser);
        await dialog(page).locator('.close-button').click();
        await page.reload();
        await page.waitForSelector('.view-tabbar');
        await page.waitForTimeout(2000);
        await expect(dialog(page)).toHaveCount(0);
    });
});
