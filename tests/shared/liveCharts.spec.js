import { collection, putAll } from './emulator.mjs';
import { test, expect, open, loaded } from './harness';

/** A depth chart stays in step with its owner's other browsers, and listens once. */
const email = 'charts@example.com';

for (const [view, stage] of [['roster', 'rosterState'], ['fa', 'fa_state_v1']]) {
    // X (L): stays until there is a backend with a sign-in and no database.
    test(`${view}: a change from another browser arrives, and a quiet page asks for nothing`, async ({ browser }) => {
        const { page, uid, traces } = await open(browser, { email });
        const [season] = Object.keys(await collection('seasons'));
        const chart = scope => `seasons/${season}/charts/${stage}/scopes/${scope}`;
        const copy = async part => Object.entries(await collection(`${chart('official')}/${part}`))
            .map(([id, fields]) => [`${chart(uid)}/${part}/${id}`, fields]);
        const rows = await copy('rows');
        await putAll([...rows, ...await copy('bands')]);

        await page.goto(`/?view=${view}`, { waitUntil: 'commit' });
        await loaded(page, email);
        await expect(page.locator('.rv-slot-name').first()).toBeVisible({ timeout: 30_000 });

        const [path, row] = rows.find(([, r]) => r.s?.[0]?.n);
        await putAll([[path, { ...row, s: [{ n: 'Changed Elsewhere', z: '53' }, ...row.s.slice(1)] }]]);
        await expect(page.locator('.rv-slot-name', { hasText: 'Elsewhere' })).toBeVisible();

        await page.waitForTimeout(2000);
        const since = traces.length;
        await page.waitForTimeout(4000);
        expect(traces.slice(since).filter(l => l.includes('[trace] snapshot'))).toEqual([]);
    });
}
