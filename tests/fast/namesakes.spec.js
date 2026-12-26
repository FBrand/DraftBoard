import { pickBoard } from '../support/header';
import { test } from '@playwright/test';
import { expect, openWarm, closeCardModal } from './helpers';
import { inStore } from '../support/kept';

/** Two men may share a name. Whatever is done to one must not reach the other. */
const NAME = 'Fernando Mendoza';
const records = page => inStore(page, name => Object.entries(JSON.parse(localStorage.getItem('db_players')))
    .filter(([, p]) => p.n === name).map(([id, p]) => ({ id, position: p.p, school: p.s ?? null })), NAME);

test('scouting: two players of one name are two players', async ({ page }) => {
    await openWarm(page, 'scouting');
    await page.waitForSelector('.sg-row', { timeout: 45_000 });
    await page.getByRole('button', { name: '+ Add Players' }).click();
    const modal = page.locator('.add-prospects');
    await modal.getByPlaceholder('Player name').first().fill(NAME);
    await modal.getByPlaceholder('e.g. EDGE').first().fill('LB');
    await modal.getByRole('button', { name: /^Review/ }).click();
    await modal.getByRole('option', { name: 'New player' }).click();
    await modal.getByRole('button', { name: /to board$/ }).click();
    await expect(modal).toBeHidden({ timeout: 20_000 });
    expect(await records(page)).toHaveLength(2);

    const rows = page.locator('.sg-row', { hasText: NAME });
    await expect(rows).toHaveCount(2);
    const linebacker = page.locator('.sg-row', { hasText: NAME }).filter({ hasText: '???' });
    const quarterback = page.locator('.sg-row', { hasText: NAME }).filter({ hasNotText: '???' });
    const panel = page.locator('.side-panel.right-panel');

    await linebacker.click();
    await expect(page.locator('.sg-row.selected')).toHaveCount(1);
    await panel.getByRole('button', { name: /Avoid/ }).first().click();
    await panel.getByPlaceholder(/Add strength/i).fill('Fills the gap');
    await panel.getByPlaceholder(/Add strength/i).press('Enter');
    await expect(panel.getByText('Fills the gap')).toBeVisible();

    // The address knows which of the two it means.
    await page.reload();
    await page.waitForSelector('.sg-row', { timeout: 45_000 });
    await expect(panel.getByText('Fills the gap')).toBeVisible({ timeout: 20_000 });

    await closeCardModal(page);
    await quarterback.click();
    await expect(page.locator('.sg-row.selected')).toHaveCount(1);
    await expect(panel).toContainText('Indiana');
    await expect(panel.getByText('Fills the gap')).toHaveCount(0);

    // He was added on one board, and every board ranks both of them.
    await closeCardModal(page);
    await pickBoard(page, 'Dan');
    await expect(rows).toHaveCount(2);

    const tags = await inStore(page, (name) => {
        const players = JSON.parse(localStorage.getItem('db_players'));
        const board = Object.entries(JSON.parse(localStorage.getItem('db_boards'))).find(([, b]) => b.g === 'consensus')[0];
        const entries = JSON.parse(localStorage.getItem(`db_boards/${board}/entries`));
        return Object.fromEntries(Object.entries(players).filter(([, p]) => p.n === name)
            .map(([id, p]) => [p.p, JSON.stringify(entries[id] ?? {}).includes('avoid')]));
    }, NAME);
    expect(tags).toEqual({ QB: false, LB: true });
});

test('the player form: a known name has to be resolved, to him or to somebody new', async ({ page }) => {
    await openWarm(page, 'fa');
    await page.waitForSelector('.roster-grid', { timeout: 45_000 });
    const [known] = await records(page);
    const form = page.locator('.modal-content');
    const open = async () => {
        await page.locator('button').filter({ hasText: /Add Candidate/i }).first().click();
        await form.locator('input').first().fill(NAME);
    };
    const position = form.locator('.up-position-pair input');
    const newPlayer = form.getByRole('option', { name: 'New player' });
    const submit = form.locator('button[type="submit"], button.primary').last();

    // The same name at the same position: it has to be said which is meant.
    await open();
    await position.fill('QB');
    await expect(form.getByText(/Pick the player/)).toBeVisible();
    await expect(submit).toBeDisabled();

    // Picked, he is the one there is.
    await form.locator('.up-match', { hasText: NAME }).first().click();
    await submit.click();
    await expect(form).toBeHidden();
    expect(await records(page)).toEqual([known]);

    // Said to be new, he is somebody else, and both are there.
    await open();
    await position.fill('LB.M');
    await newPlayer.click();
    await submit.click();
    await expect(form).toBeHidden();
    await expect.poll(async () => (await records(page)).length).toBe(2);
    await expect(page.locator('.rv-slot-name', { hasText: NAME })).toHaveCount(2);
});
