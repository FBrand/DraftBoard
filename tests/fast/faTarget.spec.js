import { test } from '@playwright/test';
import { expect, openWarm, gotoTab } from './helpers';
import { inStore } from '../support/kept';

const smith = page => inStore(page, () => Object.values(JSON.parse(localStorage.getItem('db_players'))).find(p => p.n === 'Trey Smith'));

test('free agency: a target stays at his club, and what his record lacked is kept', async ({ page }) => {
    await openWarm(page);
    // Somebody else's player, whose position and school nobody has entered.
    await inStore(page, () => {
        const players = JSON.parse(localStorage.getItem('db_players'));
        Object.assign(Object.values(players).find(p => p.n === 'Trey Smith'), { t: 'LV', p: '', s: '' });
        localStorage.setItem('db_players', JSON.stringify(players));
    });
    await page.reload();
    await gotoTab(page, 'fa');

    await page.locator('button', { hasText: 'Add Candidate' }).first().click();
    const form = page.locator('.modal-content');
    await form.getByLabel('Player Name').fill('Trey Smith');
    await form.locator('.up-match', { hasText: 'Trey Smith' }).click();
    await form.getByLabel('Position', { exact: true }).fill('IOL');
    await form.getByLabel('School').fill('Tennessee');
    await form.getByLabel('Roster Position').selectOption({ index: 1 });
    await form.getByRole('button', { name: 'Add as FA Target' }).click();

    await expect(form).toHaveCount(0);
    await expect.poll(() => smith(page)).toMatchObject({ t: 'LV', p: 'IOL', s: 'Tennessee' });
});
