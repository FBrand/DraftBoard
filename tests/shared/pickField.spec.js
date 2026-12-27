import { test, expect, open } from './harness';

/** Who was picked where is the lead drafter's to say, so nobody else is offered the field. */
// X (L): stays until there is a backend with a sign-in and no database.
test('roster card: an expert who does not lead reads the pick and cannot type one', async ({ browser }) => {
    const { page } = await open(browser, { view: 'roster', email: 'notlead@example.com' });
    await page.locator('.rv-slot-name', { hasText: 'Cyrus Allen' }).click({ timeout: 30_000 });
    const card = page.locator('.scouting-modal-box');
    await card.getByRole('button', { name: 'Edit name, position and school' }).click();

    const field = label => card.locator('.scouting-fact-field', { has: page.getByText(label, { exact: true }) });
    await expect(field('Pick')).toContainText('176');
    await expect(field('Pick').locator('input')).toHaveCount(0);
    await expect(field('Draft Year').locator('input')).toHaveCount(0);
    await expect(field('Round').locator('input')).toHaveCount(1);
});
