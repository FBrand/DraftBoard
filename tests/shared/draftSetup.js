/** The shared draft, set back to before its first pick, and somebody leading it. */
import { collection, put, putAll } from './emulator.mjs';
import { expect, open } from './harness';
import { more } from '../support/header';

/** The database alone cannot be reached; the app's own files still can. */
export const DB = /127\.0\.0\.1:808\d/;

/** The 2026 draft before its first pick, as the show's season. Returns its id. */
export async function freshDraft() {
    const s = Object.entries(await collection('seasons')).find(([, x]) => x.y === 2026)[0];
    await put('settings/show', { s });
    await putAll(Object.entries(await collection('players')).filter(([, p]) => p.y === 2026)
        .map(([id, p]) => [`players/${id}`,
            Object.fromEntries(Object.entries(p).filter(([k]) => !['y', 'k', 't', 'u', 'd'].includes(k)))]));
    await put(`draft_state/${s}`, { value: { currentPick: 1, ourPicksLeft: [9, 29], remotePicks: [] } });
    return s;
}

/** An expert on the Draft, leading it. */
export async function lead(browser, email) {
    const it = await open(browser, { email });
    await more(it.page, 'Run official Draft');
    await expect(it.page.locator('.lead-control')).toHaveText('You are leading', { timeout: 30_000 });
    return it;
}
