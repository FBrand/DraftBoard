import { expect } from '@playwright/test';

/** The review an old file opens, once every line of it is drawn (they come in steps). */
export async function review(page) {
    const modal = page.locator('.modal-content.add-prospects');
    await expect(modal.getByRole('heading')).toContainText(/\d+ problems/, { timeout: 60_000 });
    const total = Number((await modal.locator('.ap-hint').innerText()).match(/^\d+/)[0]);
    await expect(modal.locator('.ap-item')).toHaveCount(total);
    return modal;
}

/** The first candidate of everybody who has one; the others are new already. Then Import. */
export async function answerReview(page) {
    const modal = await review(page);
    await modal.locator('.ap-item').evaluateAll(items => items.forEach(
        item => item.querySelectorAll('[role="option"]')[1]?.click()));
    await modal.getByRole('button', { name: 'Import', exact: true }).click();
}
