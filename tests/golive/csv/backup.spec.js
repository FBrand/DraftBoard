/** Backup on the CSV build, where the browser holds the only copy: rows M11, M12a, M13a to M13c. */
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { example, serve, open, loaded } from '../../csv/helpers';
import { more, openBackup } from '../../support/header';
import { ownPicks } from '../../support/ownDraft';

const headline = page => page.locator('.pick-info:visible').first();
const available = page => page.locator('.left-panel .player-card:not(.drafted)');
const dialog = page => page.locator('.backup-dialog');
const reminder = page => page.locator('.backup-due', { hasText: 'Not backed up' });
const toast = page => page.locator('.app-toast');
const confirm = page => page.locator('.modal-content', { hasText: 'Import backup?' });
const taken = async page => (await ownPicks(page)).map(p => `${p.pickNumber} ${p.name}`).sort();
const reload = async (page) => { await page.reload(); await loaded(page); };

/** A private draft before its first pick, with `n` picks made. */
async function drafted(page, n = 1) {
    const files = example();
    delete files['2026/picks.csv'];
    await serve(page, files);
    await open(page, 'draft');
    await more(page, 'Run private Draft');
    await expect(page.locator('.lead-control')).toHaveText('Your own draft');
    for (let i = 1; i <= n; i++) {
        await available(page).nth(1).click();
        await expect(headline(page)).toContainText(`#${i + 1}`);
    }
    await expect.poll(async () => (await taken(page)).length).toBe(n);
}
/** The work is two days old: when the reminder speaks. */
async function twoDaysOn(page) {
    await page.evaluate(() => {
        const then = Date.now() - 2 * 86_400_000;
        localStorage.setItem('backup_v1', JSON.stringify({ since: then, last: then }));
    });
    await reload(page);
}
async function download(page) {
    const d = page.waitForEvent('download', { timeout: 60_000 });
    await dialog(page).getByRole('button', { name: 'Download backup' }).click();
    return readFileSync(await (await d).path(), 'utf8');
}
async function saved(page) {
    await openBackup(page);
    const text = await download(page);
    await dialog(page).getByRole('button', { name: 'Close' }).click();
    return text;
}
async function importing(page, text) {
    await openBackup(page);
    const chooser = page.waitForEvent('filechooser');
    await dialog(page).getByRole('button', { name: 'Import backup' }).click();
    await (await chooser).setFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(text) });
}
const replace = page => confirm(page).getByRole('button', { name: 'Replace everything' });

test.describe('M13a Back up', () => {
    test('happy: the reminder opens the window, the file is made and the line goes', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:backup', '@GUIDE:backup'] }, async ({ page }) => {
        await drafted(page);
        await expect(reminder(page)).toHaveCount(0);
        await twoDaysOn(page);
        await reminder(page).getByRole('button', { name: 'Back up' }).click();
        const file = await download(page);
        expect(JSON.parse(file).format).toBe('draftboard-session');
        await expect(dialog(page)).toContainText('Last download');
        await expect(reminder(page)).toHaveCount(0);
        await reload(page);
        await expect(reminder(page)).toHaveCount(0);
    });
    test('bad: opened and closed without a download, the line stays', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:backup', '@GUIDE:backup'] }, async ({ page }) => {
        await drafted(page);
        await twoDaysOn(page);
        await reminder(page).getByRole('button', { name: 'Back up' }).click();
        await expect(dialog(page)).toContainText('No backup downloaded yet.');
        await page.keyboard.press('Escape');
        await expect(dialog(page)).toHaveCount(0);
        await expect(reminder(page)).toBeVisible();
    });
    test('bad: with the network gone the file is still made and holds the work', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:backup', '@GUIDE:backup'] }, async ({ page }) => {
        await drafted(page, 2);
        const picks = await ownPicks(page);
        await page.context().setOffline(true);
        const file = await saved(page);
        await page.context().setOffline(false);
        for (const pick of picks) expect(file).toContain(pick.name);
    });
});

test.describe('M13b Not now', () => {
    const hush = page => reminder(page).getByRole('button', { name: 'Not now' }).click();
    test('happy: the line goes and stays gone after a reload', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:backup', '@GUIDE:backup'] }, async ({ page }) => {
        await drafted(page);
        await twoDaysOn(page);
        await hush(page);
        await expect(reminder(page)).toHaveCount(0);
        await reload(page);
        await expect(reminder(page)).toHaveCount(0);
    });
    test('bad: it takes nothing away, and no download is claimed', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:backup', '@GUIDE:backup'] }, async ({ page }) => {
        await drafted(page);
        await twoDaysOn(page);
        await hush(page);
        await openBackup(page);
        await expect(dialog(page)).toContainText('No backup downloaded yet.');
        expect(await taken(page)).toHaveLength(1);
    });
    test('bad: a week later with something new the line is back', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:backup', '@GUIDE:backup'] }, async ({ page }) => {
        await drafted(page);
        await twoDaysOn(page);
        await hush(page);
        await page.evaluate(() => {
            const day = 86_400_000;
            localStorage.setItem('backup_v1', JSON.stringify({ since: Date.now() - 10 * day, last: Date.now() - day, quiet: Date.now() - 8 * day }));
        });
        await reload(page);
        await expect(reminder(page)).toBeVisible();
    });
});

/** A browser that answers the request for permanent storage as told. */
const storage = (page, answer) => page.addInitScript((grant) => {
    const held = () => sessionStorage.getItem('kept') === 'yes';
    navigator.storage.persisted = async () => held();
    // The app also asks by itself at the start: allowed only from the button on.
    navigator.storage.persist = async () => {
        const ok = grant && sessionStorage.getItem('pressed') === 'yes';
        if (ok) sessionStorage.setItem('kept', 'yes');
        return ok;
    };
}, answer);
const allow = page => dialog(page).getByRole('button', { name: 'Allow permanent storage' });

test.describe('M13c Allow permanent storage', () => {
    test('happy: allowed, it says so and offers it no more, after a reload too', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:backup', '@GUIDE:backup'] }, async ({ page }) => {
        await storage(page, true);
        await drafted(page, 0);
        await openBackup(page);
        await page.evaluate(() => sessionStorage.setItem('pressed', 'yes'));
        await allow(page).click();
        await expect(dialog(page)).toContainText('Permanent storage is allowed.');
        await reload(page);
        await openBackup(page);
        await expect(dialog(page)).toContainText('Permanent storage is allowed.');
        await expect(allow(page)).toHaveCount(0);
    });
    test('bad: refused by the browser, it says so and can be asked again', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:backup', '@GUIDE:backup'] }, async ({ page }) => {
        await storage(page, false);
        await drafted(page, 0);
        await openBackup(page);
        await allow(page).click();
        await expect(dialog(page)).toContainText('The browser said no.');
        await expect(allow(page)).toBeEnabled();
    });
    test('bad: a browser without the feature is offered nothing', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:backup', '@GUIDE:backup'] }, async ({ page }) => {
        await page.addInitScript(() => { Object.defineProperty(navigator, 'storage', { value: undefined }); });
        await drafted(page, 0);
        await openBackup(page);
        await expect(dialog(page)).toContainText('lives in this browser only');
        await expect(allow(page)).toHaveCount(0);
    });
});

test.describe('M12a import own work', () => {
    /** One pick in the file, a second made after it. */
    async function withFile(page) {
        await drafted(page, 1);
        const then = await taken(page);
        const file = await saved(page);
        await available(page).nth(1).click();
        await expect(headline(page)).toContainText('#3');
        await expect.poll(async () => (await taken(page)).length).toBe(2);
        return { file, then, now: await taken(page) };
    }
    test('happy: replaced by the file, after a reload too', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:backup', '@GUIDE:backup'] }, async ({ page }) => {
        const { file, then } = await withFile(page);
        await importing(page, file);
        await replace(page).click();
        await loaded(page);
        /* The import reloads the page, which a read may run into: asked again. */
        await expect.poll(() => taken(page).catch(() => null), { timeout: 30_000 }).toEqual(then);
        await reload(page);
        await expect(headline(page)).toContainText('#2');
    });
    test('bad: cancel changes nothing', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:backup', '@GUIDE:backup'] }, async ({ page }) => {
        const { file, now } = await withFile(page);
        await importing(page, file);
        await confirm(page).getByRole('button', { name: 'Cancel' }).click();
        await expect(confirm(page)).toHaveCount(0);
        await reload(page);
        expect(await taken(page)).toEqual(now);
    });
    for (const [what, damage, says] of [
        ['a cut-off file', text => text.slice(0, text.length / 2), /Not a|could not|damaged/i],
        ['a file of a newer version', text => JSON.stringify({ ...JSON.parse(text), version: 99 }), /newer/i],
        ['a file that is something else', () => '{"hello":1}', /Not a DraftBoard/i],
    ]) {
        test(`bad: ${what} is refused and says why, nothing changed`, { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:backup', '@GUIDE:backup', '@SPECS:files', '@GUIDE:files'] }, async ({ page }) => {
            const { file, now } = await withFile(page);
            await importing(page, damage(file));
            await replace(page).click();
            await expect(toast(page)).toContainText(says, { timeout: 30_000 });
            expect(await taken(page)).toEqual(now);
        });
    }
});

test.describe('M12b a stranger\x27s file', () => {
    /** Somebody else's browser: two picks, saved to a file. */
    async function theirFile(browser) {
        const context = await browser.newContext();
        const other = await context.newPage();
        await drafted(other, 2);
        const picks = await taken(other);
        const file = await saved(other);
        await context.close();
        return { file, picks };
    }
    test('happy: asked first, then theirs is what is held', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:backup', '@GUIDE:backup'] }, async ({ page, browser }) => {
        const theirs = await theirFile(browser);
        await drafted(page, 1);
        const mine = await taken(page);
        await importing(page, theirs.file);
        await expect(confirm(page)).toContainText('replaces your current draft');
        expect(await taken(page)).toEqual(mine);
        await replace(page).click();
        await loaded(page);
        /* The import reloads the page, which a read may run into: asked again. */
        await expect.poll(() => taken(page).catch(() => null), { timeout: 30_000 }).toEqual(theirs.picks);
    });
    test('bad: cancelled, my own work is all still there', { tag: ['@SPECS:csv', '@GUIDE:csv', '@SPECS:backup', '@GUIDE:backup'] }, async ({ page, browser }) => {
        const theirs = await theirFile(browser);
        await drafted(page, 1);
        const mine = await taken(page);
        await importing(page, theirs.file);
        await confirm(page).getByRole('button', { name: 'Cancel' }).click();
        await reload(page);
        expect(await taken(page)).toEqual(mine);
    });
});
