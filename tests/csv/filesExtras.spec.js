import { test, expect } from '@playwright/test';
import { BUILDS, exported, imported, visitor } from '../support/files';
import { SAID, addSpot, card, openRemarks, remark, spots } from '../support/fileExtras';
import { addPlayers, newBoard, place, rollOver, row, seasonRows, settled, tab, view } from '../support/viewer';

test('visitor: remark, free agency and a season of their own come back in an empty browser', async ({ browser }) => {
    test.setTimeout(240_000);
    const page = await (await visitor(browser, BUILDS.local)).newPage();
    await page.goto('/?view=scouting');
    await settled(page);
    await remark(page, SAID);
    await tab(page, 'fa');
    const wanted = await addSpot(page);
    const year = await rollOver(page);
    await tab(page, 'scouting');
    await newBoard(page, 'Next Year');
    await addPlayers(page, ['Anna Prospect']);
    await place(page, 'Anna Prospect', 2);
    const file = await exported(page, 'visitor');

    const other = await (await visitor(browser, BUILDS.local)).newPage();
    await other.goto('/?view=scouting');
    await settled(other);
    await imported(other, file);
    // The season they work in came with the file.
    const rows = await seasonRows(other);
    expect(rows.find(r => r.startsWith(String(year))), rows.join(' / ')).toMatch(/yours.*open/i);
    await tab(other, 'scouting');
    await other.locator('.top-panel').getByRole('button', { name: /Next Year/ }).first().click();
    await expect(row(other, 'Anna Prospect')).toBeVisible();
    await expect(row(other, 'Anna Prospect')).not.toContainText('???');

    await view(other, year - 1);
    await tab(other, 'scouting');
    await openRemarks(other);
    await expect(card(other).getByText(SAID)).toBeVisible();
    await tab(other, 'fa');
    await expect(spots(other)).toHaveCount(wanted);
});
