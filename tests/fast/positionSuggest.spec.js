import { test, expect } from '@playwright/test';
import { openWarm } from './helpers';

test('a position field suggests what players play, in order, and takes anything', async ({ page }) => {
    await openWarm(page, 'scouting', { full: true });
    await page.getByRole('button', { name: '+ Add Players' }).click();
    const field = page.locator('.add-prospects input[placeholder="e.g. EDGE"]').first();
    await field.click();
    const suggested = await field.evaluate(i => [...i.list.options].map(o => o.value));
    expect(suggested).toContain('QB');
    expect(suggested).toEqual([...suggested].sort());
    expect(new Set(suggested).size).toBe(suggested.length);
    await field.fill('GUNNER');
    await expect(field).toHaveValue('GUNNER');
});
