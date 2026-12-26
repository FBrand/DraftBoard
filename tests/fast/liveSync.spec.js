import { readFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { expect, openWarm, gotoTab } from './helpers';

const FEED = {
    picks: [
        { overall: 1, teamId: '22', athlete: { displayName: 'Feed Rookie One' } },
        { overall: 2, teamId: '12', athlete: { displayName: 'Feed Rookie Two' } },
        { overall: 9, teamId: '12' },
    ],
};

test('draft: Live Sync fills a pick once, keeps an undo, and says when it cannot read', async ({ page }) => {
    let status = 200;
    let polls = 0;
    await page.route('**/site.api.espn.com/**', route => {
        polls += 1;
        return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(FEED), headers: { 'access-control-allow-origin': '*' } });
    });
    await openWarm(page);
    await page.goto('/?sync=true');
    await gotoTab(page, 'draft');
    const headline = page.locator('.pick-info:visible').first();
    await expect(headline).toContainText('DRAFT COMPLETE', { timeout: 30_000 });
    await page.locator('button').filter({ hasText: /^More/ }).first().click();
    await page.locator('[role="menuitem"], .app-menu-item').filter({ hasText: /Reset Draft/ }).first().click();
    await page.getByRole('button', { name: 'Reset draft', exact: true }).click();
    await expect(headline).toContainText('#1');

    const toggle = page.getByLabel('Live Sync').first();
    await toggle.check();
    await expect(headline).toContainText('#3');

    // What the feed changed is read once more; an answer that changes nothing
    // asks for no further one, or somebody else's server is asked without end.
    await page.waitForTimeout(2000);
    const settled = polls;
    await page.waitForTimeout(3000);
    expect(polls).toBe(settled);

    // Every change polls again at once, which is what used to put the pick back.
    const before = polls;
    await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
    await expect.poll(() => polls).toBeGreaterThan(before);
    await page.waitForTimeout(1000);
    await expect(headline).toContainText('#2');

    status = 500;
    await toggle.uncheck();
    await toggle.check();
    await expect(page.getByText('Live Sync could not read the picks.')).toBeVisible();
    await expect(headline).toContainText('#2');
});

test('draft: a pick made while Live Sync is still reading is kept', async ({ page }) => {
    // Each read is answered when the test says so.
    const waiting = [];
    await page.route('**/site.api.espn.com/**', async route => {
        await new Promise(answer => waiting.push(answer));
        await route.fulfill({ contentType: 'application/json', body: JSON.stringify(FEED), headers: { 'access-control-allow-origin': '*' } });
    });
    await openWarm(page);
    await page.goto('/?sync=true');
    await gotoTab(page, 'draft');
    const headline = page.locator('.pick-info:visible').first();
    const more = async item => {
        await page.locator('button').filter({ hasText: /^More/ }).first().click();
        await page.locator('[role="menuitem"], .app-menu-item').filter({ hasText: item }).first().click();
    };
    await expect(headline).toContainText('DRAFT COMPLETE', { timeout: 30_000 });
    await more(/Reset Draft/);
    await page.getByRole('button', { name: 'Reset draft', exact: true }).click();
    await expect(headline).toContainText('#1');

    await page.getByLabel('Live Sync').first().check();
    await expect.poll(() => waiting.length).toBe(1);
    await page.getByRole('button', { name: '+ Draft Unranked Player' }).first().click();
    const form = page.locator('.modal-content');
    await form.locator('input').first().fill('Handpicked Harry');
    await form.getByPlaceholder('e.g. LB').fill('QB');
    await form.getByRole('button', { name: /^Draft/ }).last().click();
    await expect(headline).toContainText('#2');
    await expect.poll(() => waiting.length).toBeGreaterThan(1);

    waiting[0]();
    await page.waitForTimeout(1000);
    waiting.slice(1).forEach(answer => answer());
    await expect(headline).toContainText('#3');
    const download = page.waitForEvent('download');
    await more(/Save Picks/);
    const file = readFileSync(await (await download).path(), 'utf8');
    expect(file).toMatch(/^[^,]*,Handpicked Harry,QB,,1,/m);
    expect(file).toMatch(/^[^,]*,Feed Rookie Two,URA,,2,/m);
});
