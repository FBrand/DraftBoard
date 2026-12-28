/** A card one only reads still shows what you wrote on the player. */
import { test, expect } from '@playwright/test';
import { SAID, card, openHim, remark } from '../support/fileExtras';
import { rollOver, settled, tab, view } from '../support/viewer';

test('your remark shows on an older season\x27s card without the pencil', async ({ page }) => {
    await page.goto('/?view=scouting');
    await settled(page);
    await remark(page, SAID);
    const year = await rollOver(page);
    await view(page, year - 1);
    await tab(page, 'scouting');
    await openHim(page);
    await expect(card(page).getByText(SAID)).toBeVisible();
    await expect(card(page)).not.toContainText(/Not scouted yet/i);
});
