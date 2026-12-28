/** What a backup also holds, beside boards, roster and draft: a remark and a free agency chart. */
import { expect } from '@playwright/test';
import { openCard } from './viewer';

export const NAME = 'Fernando Mendoza';
export const SAID = 'Said before the file';
export const remark = async (page, text) => {
    await openCard(page, NAME);
    const input = page.getByPlaceholder(/^Add strength/i).first();
    await input.fill(text);
    await input.press('Enter');
    await expect(page.getByText(text)).toBeVisible();
};
export const spots = page => page.locator('.rv-pos-ctrl').first();
export const addSpot = async (page, n) => {
    await spots(page).getByRole('button', { name: '+' }).click();
    await expect(spots(page)).toContainText(String(n));
};
