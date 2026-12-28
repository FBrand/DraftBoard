/** What a visitor does with files and with their browser storage, for the specs that try it. */
import { expect, test } from '@playwright/test';
import { expectTagged, newBoard, reloading, settled, tab, tag, draft } from './viewer';
import { more, pickBoard } from './header';
import { dragTo } from '../fast/helpers';

export const BUILDS = {
    local: `http://localhost:${process.env.PORT ?? 4183}`,
    csv: `http://localhost:${process.env.CSV_PORT ?? 4185}`,
};
export const PLAYER = 'Fernando Mendoza';
/** Exported by the Firebase build of 7ff0d65: fullSession's viewer, who put him on injured reserve. */
export const FROM_FIREBASE = 'tests/fixtures/sessions/from-firebase-build.json';
export const HURT = 'Tyquan Thornton';

export const visitor = (browser, base) => browser.newContext({ viewport: { width: 1600, height: 900 }, baseURL: base });

export async function visit(context, view) {
    const page = await context.newPage();
    await page.goto(`/?view=${view}`);
    await settled(page);
    return page;
}

/** A browser with nothing kept, on the CSV build. `blocked`: the data files out of reach. */
export async function fresh(browser, view, { blocked } = {}) {
    const page = await (await visitor(browser, BUILDS.csv)).newPage();
    if (blocked) await page.route('**/data/**', route => route.abort());
    await page.goto(`/?view=${view}`);
    await settled(page);
    return page;
}

export const manage = async (page, item) => {
    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name: item }).click();
};

export const exported = async (page, name) => {
    const download = page.waitForEvent('download', { timeout: 90_000 });
    await manage(page, 'Export Full Session…');
    const file = test.info().outputPath(`${name}.json`);
    await (await download).saveAs(file);
    return file;
};

export const imported = async (page, file) => {
    const chooser = page.waitForEvent('filechooser');
    await manage(page, 'Import Full Session…');
    await (await chooser).setFiles(file);
    await reloading(page, () => page.getByRole('button', { name: 'Replace everything' }).click());
};

/** Does the viewer's work and returns who they put on injured reserve. */
export async function work(page) {
    await newBoard(page, 'Mine');
    await tag(page, PLAYER);

    await tab(page, 'roster');
    const slot = page.locator('.roster-grid .rv-slot.filled').first();
    await expect(slot).toBeVisible({ timeout: 30_000 });
    const hurt = (await slot.locator('.rv-slot-name').innerText()).trim();
    await dragTo(page, slot, page.locator('.roster-ir').first());
    await expect(page.locator('.roster-ir')).toContainText(hurt);

    await tab(page, 'draft');
    // Theirs ranks nobody yet, and the draft list shows ranked players only.
    await pickBoard(page, 'Consensus');
    await more(page, 'Draft on your own');
    await more(page, /Reset Draft/);
    await page.getByRole('button', { name: 'Reset draft', exact: true }).click();
    await expect(page.locator('.pick-section')).toContainText('#1');
    await draft(page, PLAYER);
    await expect(page.locator('.pick-section')).toContainText('#2');
    return hurt;
}

export async function shows(page, hurt) {
    await tab(page, 'draft');
    await expect(page.locator('.pick-section'), 'their draft').toContainText('#2', { timeout: 30_000 });
    await tab(page, 'roster');
    await expect(page.locator('.roster-ir'), 'their chart').toContainText(hurt, { timeout: 30_000 });
    await tab(page, 'scouting');
    // With four boards the personal ones are in a menu, named for the one showing.
    await page.locator('.top-panel').getByRole('button', { name: /^(Experts|Mine) ▾$/ }).click();
    await page.getByRole('menuitem', { name: 'Mine', exact: true }).click();
    await expectTagged(page, PLAYER);
}
