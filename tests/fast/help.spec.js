import { test } from '@playwright/test';
import { expect, gotoTab, openWarm, trackErrors } from './helpers';
import { more } from '../support/header';

/** A tab for each phase: its More menu opens it, a link moves between them, and the address says which. */
const PHASES = [['fa', /Free Agency/], ['scouting', /Scouting/], ['draft', /Draft Board/], ['udfa', /UDFA/], ['roster', /Roster/]];

test('each phase\'s More menu opens its help', async ({ page }) => {
    const errors = trackErrors(page);
    await openWarm(page);
    const help = page.getByRole('dialog', { name: 'Help' });
    for (const [tab, title] of PHASES) {
        await gotoTab(page, tab);
        await more(page, 'Help');
        await expect(help.locator('h1')).toHaveText(title);
        // Nothing of the screen underneath lies on top of the window.
        const over = await page.evaluate(() => [...document.querySelectorAll('.sidebar-toggle')].filter(el => el.getBoundingClientRect().width).map((el) => {
            const r = el.getBoundingClientRect();
            return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.help-overlay');
        }));
        expect(over).not.toContain(false);
        await expect(page).toHaveURL(new RegExp(`help=${tab}`));
        await page.keyboard.press('Escape');
        await expect(help).toBeHidden();
        await expect(page).not.toHaveURL(/help=/);
    }
    expect(errors, errors.join('\n')).toEqual([]);
});

test('a link moves to its heading in another tab, and the address opens a tab', async ({ page }) => {
    await openWarm(page);
    await page.goto('/?help=roster');
    const help = page.getByRole('dialog', { name: 'Help' });
    await expect(help.locator('h1')).toHaveText(/Roster/, { timeout: 30_000 });
    await help.getByRole('link', { name: 'Free Agency' }).first().click();
    await expect(help.locator('h1')).toHaveText(/Free Agency/);
    await expect(page).toHaveURL(/help=fa/);

    // Where nobody can sign in, nothing speaks of signing in.
    await expect(help).not.toContainText(/Sign in|For experts|expert help/);
    await page.goto('/?help=basics');
    await expect(help.locator('h1')).toHaveText('Basics', { timeout: 30_000 });
    await expect(help).not.toContainText(/Sign in|expert/i);
    await help.getByRole('button', { name: 'Close' }).click();
    await expect(help).toBeHidden();
});
