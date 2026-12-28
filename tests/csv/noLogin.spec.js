import { test, expect } from '@playwright/test';
import { example, open, serve } from './helpers';
import {
    addPlayers, expectRound, expectTagged, ownLayer, draft, place, reload, listed,
    rollOver, row, seasonRows, submitBoard, tab, tag,
} from '../support/viewer';
import { pickBoard } from '../support/header';

test('"csv version missing season rollover": a visitor starts a season and works in it', async ({ page }) => {
    await open(page, 'roster');
    const year = await rollOver(page);
    expect((await seasonRows(page)).find(r => r.startsWith(String(year)))).toMatch(/yours/i);
    expect(Object.keys((await ownLayer(page, 'csv')).players ?? {}), 'no published player is copied').toEqual([]);
    await tab(page, 'fa');
    await expect(page.locator('.rv-slot.filled', { hasText: 'Patrick Mahomes' })).toBeVisible();
    await tab(page, 'roster');
    await expect(page.locator('.rv-slot.filled')).toHaveCount(0);

    await tab(page, 'scouting');
    await addPlayers(page, ['Viewer Alpha', 'Viewer Beta', 'Viewer Gamma']);
    await tag(page, 'Viewer Alpha');
    await place(page, 'Viewer Beta', 2);
    await tab(page, 'draft');
    await expect(page.locator('.pick-section'), '"treated as a viewer": "Draft on your own" is not needed in a season only theirs').toContainText('#1');
    await tab(page, 'scouting');
    await place(page, 'Viewer Gamma', 3);
    await tab(page, 'draft');
    await draft(page, 'Viewer Gamma');
    await expect(page.locator('.pick-section')).toContainText('#2');

    await reload(page);
    await expect(page.locator('.pick-section')).toContainText('#2');
    await tab(page, 'scouting');
    await expectTagged(page, 'Viewer Alpha');
    await expectRound(page, 'Viewer Beta', 2);
});

test('"local and official seasons merge once both are present": the files bring the year the visitor started', async ({ page }) => {
    await open(page, 'scouting');
    const year = await rollOver(page);
    await tab(page, 'scouting');
    await addPlayers(page, ['Viewer Alpha', 'Viewer Beta', 'Viewer Gamma']);
    await tag(page, 'Viewer Alpha');
    await place(page, 'Viewer Beta', 2);
    await tab(page, 'draft');
    await tab(page, 'scouting');
    await place(page, 'Viewer Gamma', 3);
    await tab(page, 'draft');
    await draft(page, 'Viewer Gamma');
    const mine = (await ownLayer(page, 'csv')).players ?? {};
    const idOf = name => Object.keys(mine).find(id => mine[id].n === name);

    const files = example();
    files[`${year}/boards/consensus.csv`] = [
        'id,name,position,school,round,tier',
        `${idOf('Viewer Alpha')},Viewer Alpha,QB,,3,1`,
        `${idOf('Viewer Beta')},Viewer Beta,QB,,4,1`,
        'p_filegamma,File Gamma,QB,Iowa,1,1',
    ].join('\n');
    await serve(page, files);
    await reload(page);

    expect((await seasonRows(page)).filter(r => r.startsWith(String(year)))).toHaveLength(1);
    await page.locator('.top-panel').getByRole('button', { name: /^More/ }).click();
    await expect(page.getByRole('menuitem', { name: 'Follow the live draft' })).toBeVisible();
    await page.keyboard.press('Escape');
    await tab(page, 'scouting');
    // The files' board is theirs to read; the visitor's own stays beside it.
    await pickBoard(page, 'Consensus');
    await expect(row(page, 'File Gamma')).toBeVisible();
    await expect(row(page, 'Viewer Alpha')).not.toContainText('???');
    await pickBoard(page, 'Consensus (mine)');
    await expectTagged(page, 'Viewer Alpha');
    await expectRound(page, 'Viewer Beta', 2);
});

test('"treated as a viewer": a visitor makes a board, keeps it, and no sign-in code is loaded', async ({ page }) => {
    const scripts = [];
    page.on('response', async (response) => {
        if (/\.js($|\?)/.test(response.url())) scripts.push(await response.text().catch(() => ''));
    });
    await open(page, 'scouting');
    await submitBoard(page, 'Mine');
    // Long enough for a sign-in library to be asked for.
    await page.waitForTimeout(3000);
    expect(scripts.some(s => s.includes('identitytoolkit.googleapis.com')), 'no sign-in code').toBe(false);
    await expect(listed(page, 'Mine')).toHaveCount(1);
    await reload(page);
    await expect(listed(page, 'Mine')).toHaveCount(1);
});
