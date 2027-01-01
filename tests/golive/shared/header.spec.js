/** Header and everywhere, rows G1 to G8. */
import { readFileSync } from 'node:fs';
import { collection, collectionGroup, doc, inviteExpert, put, remove } from '../../shared/emulator.mjs';
import { test, expect, open, loaded, signIn, sessionKept } from '../../shared/harness';
import { openHim, openRemarks } from '../../support/fileExtras';
import { inStore } from '../../support/kept';

const ME = 'second@example.com';
const DB = /127\.0\.0\.1:808\d/;
const AUTH = /127\.0\.0\.1:9098|identitytoolkit|securetoken/;
const tab = (page, name) => page.locator('.view-tabbar button', { hasText: name });
const view = page => new URL(page.url()).searchParams.get('view');
const header = page => page.locator('.session-user-name');
const signInButton = page => page.getByRole('button', { name: 'Sign in', exact: true });
const signOut = page => page.getByRole('button', { name: 'Sign out', exact: true });
const bar = page => page.locator('.sync-status:not(.backup-due)');
const help = page => page.getByRole('dialog', { name: 'Help' });
const toast = page => page.locator('.app-toast');
async function cutOff(page) {
    await page.route(DB, route => route.abort());
    await page.context().setOffline(true);
}
async function online(page) {
    await page.unroute(DB);
    await page.context().setOffline(false);
}
/** The writes this browser still holds, whatever the bar says. */
const queued = async page => JSON.stringify(await inStore(page, () => JSON.parse(localStorage.getItem('pending_writes_v1') ?? '[]')));
const broken = page => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    return errors;
};

test.describe('G1 phase tabs', () => {
    test('happy: every tab opens its stage and says so in the address', { tag: ['@SPECS:navigation', '@GUIDE:navigation'] }, async ({ browser }) => {
        const { page } = await open(browser);
        for (const [name, id, shown] of [['Free Agency', 'fa', '.roster-view'], ['Scouting', 'scouting', '.scouting-layout'],
            ['UDFA', 'udfa', '.udfa-body'], ['Roster', 'roster', '.roster-view'], ['Draft Board', 'draft', '.main-layout']]) {
            await tab(page, name).click();
            await expect(page.locator('.view-tab.active')).toContainText(name);
            await expect(page.locator(shown).first()).toBeVisible();
            expect(view(page)).toBe(id);
        }
    });
    test('bad: an address naming no stage still opens the app', { tag: ['@SPECS:navigation', '@GUIDE:navigation'] }, async ({ browser }) => {
        const { page } = await open(browser);
        const errors = broken(page);
        await page.goto('/?view=nonsense');
        await loaded(page);
        await expect(page.locator('.roster-view, .main-layout, .scouting-layout').first()).toBeVisible();
        expect(errors).toEqual([]);
    });
    test('bad: back, forward and reload land on the stage of the address', { tag: ['@SPECS:navigation', '@GUIDE:navigation'] }, async ({ browser }) => {
        const { page } = await open(browser);
        await tab(page, 'Scouting').click();
        await tab(page, 'Roster').click();
        await page.goBack();
        await expect(page.locator('.view-tab.active')).toContainText('Scouting');
        await expect(page.locator('.scouting-layout')).toBeVisible();
        await page.goForward();
        await expect(page.locator('.view-tab.active')).toContainText('Roster');
        await expect(page.locator('.roster-view')).toBeVisible();
        await page.reload();
        await loaded(page);
        await expect(page.locator('.view-tab.active')).toContainText('Roster');
        await expect(page.locator('.roster-view')).toBeVisible();
    });
});

test.describe('G2 help', () => {
    const opener = page => page.getByRole('button', { name: /Help$/ }).first();
    const current = page => help(page).locator('nav [aria-current="page"]');
    /* PLAN-HELP: the top "? Help" opens Basics; a phase's More menu opens its own tab. */
    test('happy: the header opens Basics, the More menu the screen\x27s topic, and it closes', { tag: ['@SPECS:navigation', '@GUIDE:navigation'] }, async ({ browser }) => {
        const { page } = await open(browser);
        await opener(page).click();
        await expect(current(page)).toContainText('Basics');
        await help(page).getByRole('button', { name: 'Close', exact: true }).click();
        await expect(help(page)).toHaveCount(0);
        expect(new URL(page.url()).searchParams.get('help')).toBe(null);
        await page.locator('.top-panel').getByRole('button', { name: /^More/ }).click();
        await page.getByRole('menuitem', { name: 'Help' }).click();
        await expect(current(page)).toContainText('Draft');
    });
    test('bad: a topic that does not exist opens the help all the same', { tag: ['@SPECS:navigation', '@GUIDE:navigation'] }, async ({ browser }) => {
        const { page } = await open(browser);
        const errors = broken(page);
        await page.goto('/?help=nonsense');
        await expect(help(page).locator('h1').first()).not.toBeEmpty({ timeout: 60_000 });
        expect(errors).toEqual([]);
    });
    test('bad: Escape and a click beside it close it, the screen stays', { tag: ['@SPECS:navigation', '@GUIDE:navigation'] }, async ({ browser }) => {
        const { page } = await open(browser, { view: 'scouting' });
        await opener(page).click();
        await expect(help(page)).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(help(page)).toHaveCount(0);
        await opener(page).click();
        await page.locator('.help-overlay').click({ position: { x: 5, y: 5 } });
        await expect(help(page)).toHaveCount(0);
        await expect(page.locator('.scouting-layout')).toBeVisible();
    });
});

/* The Google window itself needs a Google script this machine cannot reach: the button
   up to that window, and what follows a sign-in, are what can be tested here. */
test.describe('G3 sign in', () => {
    test('happy: somebody invited is signed in and named, on the open page', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        const { page } = await open(browser);
        await signIn(page, ME);
        await expect(header(page)).toHaveText('second', { timeout: 60_000 });
        await expect(signInButton(page)).toHaveCount(0);
    });
    test('bad: somebody signed in but never invited is no expert', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        const { page } = await open(browser);
        await page.waitForFunction(() => typeof globalThis.__testSignIn === 'function');
        await expect.poll(() => page.evaluate(sessionKept), { timeout: 30_000 }).toBe(true);
        await page.evaluate(() => globalThis.__testSignIn({ email: 'stranger@example.com' })).catch(() => {});
        await page.waitForTimeout(5000);
        await expect(header(page)).toHaveCount(0);
        await expect(signInButton(page)).toBeVisible();
    });
    test('bad: with Google out of reach the button says so and stays usable', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        const { page } = await open(browser);
        await signInButton(page).click();
        await expect(page.locator('.session-user-problem')).toBeVisible({ timeout: 60_000 });
        await expect(signInButton(page)).toBeEnabled();
        await expect(header(page)).toHaveCount(0);
    });
});

test.describe('G4 sign out', () => {
    test('happy: signed out, and still after a reload', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in', '@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { page } = await open(browser, { email: ME });
        await signOut(page).click();
        /* The app's own write may still be on its way, and then it rightly asks first. */
        await page.locator('.modal-content', { hasText: 'Sign out with unsaved changes?' })
            .getByRole('button', { name: 'Sign out' }).click({ timeout: 5000 }).catch(() => {});
        await expect(signInButton(page)).toBeVisible({ timeout: 60_000 });
        await page.reload();
        await loaded(page);
        await expect(signInButton(page)).toBeVisible();
        await expect(header(page)).toHaveCount(0);
    });
    /* SPEC "Working together": what changes reaches the screen without a reload. */
    test('bad: a second tab of the same browser does not stay signed in', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in', '@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { page } = await open(browser, { email: ME });
        const second = await page.context().newPage();
        await second.goto('/?view=draft');
        await loaded(second, ME);
        await signOut(page).click();
        await expect(signInButton(page)).toBeVisible({ timeout: 60_000 });
        await expect(header(second)).toHaveCount(0, { timeout: 60_000 });
    });
    test('bad: with a change the database refused it asks, and cancel keeps you signed in', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in', '@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { page } = await refused(browser);
        await signOut(page).click();
        const asked = page.locator('.modal-content', { hasText: 'Sign out with unsaved changes?' });
        await expect(asked).toContainText('1 change has not reached the database');
        await asked.getByRole('button', { name: 'Cancel' }).click();
        await expect(header(page)).toHaveText('second');
        await expect(bar(page)).toContainText('the database refused');
        expect(await queued(page)).toContain('Refused remark');
        expect(await stored()).not.toContain('Refused remark');
    });
    test('bad: with a change still waiting for the connection, it asks too', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in', '@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { page } = await open(browser, { view: 'scouting', email: ME });
        await openHim(page);
        await page.route(DB, route => route.abort());
        const field = await openRemarks(page);
        await field.fill('Waiting remark');
        await field.press('Enter');
        await expect(bar(page)).toContainText(/Saving|unsaved/, { timeout: 30_000 });
        await signOut(page).click();
        await expect(page.locator('.modal-content')).toContainText('has not reached the database', { timeout: 30_000 });
        await page.locator('.modal-content').getByRole('button', { name: 'Cancel' }).click();
        await expect(header(page)).toHaveText('second');
        expect(await queued(page)).toContain('Waiting remark');
    });
    /* The question's own text: "It stays in this browser for when you sign in here again." */
    test('bad: signed out all the same, the change is kept for the next sign-in and sent nowhere', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in', '@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { page } = await refused(browser);
        await signOut(page).click();
        await page.evaluate(() => { window.__same = true; });
        await page.locator('.modal-content').getByRole('button', { name: 'Sign out' }).click();
        await page.waitForFunction(() => !window.__same, null, { timeout: 60_000 });
        await loaded(page);
        await expect(bar(page)).toHaveCount(0);
        expect(await queued(page)).toContain('Refused remark');
        expect(await stored()).not.toContain('Refused remark');
        await inviteExpert(ME);
        await signIn(page, ME);
        await expect(async () => {
            const sent = (await stored()).includes('Refused remark');
            expect(sent || (await queued(page)).includes('Refused remark'), 'neither stored nor waiting').toBe(true);
            expect(sent || await bar(page).count() > 0, 'waiting, and not shown').toBe(true);
        }).toPass({ timeout: 60_000 });
    });
});

/** Signed in, but whether still invited cannot be asked. */
async function unconfirmed(browser) {
    const it = await open(browser, { email: ME });
    await it.page.route(DB, route => route.abort());
    await it.page.reload({ waitUntil: 'commit' });
    await expect(it.page.locator('.session-user-problem').first()).toContainText('could not confirm access yet', { timeout: 60_000 });
    return it;
}
const retry = page => page.getByRole('button', { name: 'Retry', exact: true });
/** "Try again in a moment": pressed again for as long as a person might. */
const pressUntil = (page, done) => expect(async () => {
    if (await retry(page).count()) await retry(page).click();
    await done();
}).toPass({ timeout: 90_000 });

test.describe('G5 check access again', () => {
    test('happy: it confirms once the database answers', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        const { page } = await unconfirmed(browser);
        await page.unroute(DB);
        await pressUntil(page, () => expect(header(page)).toHaveText('second', { timeout: 5000 }));
    });
    test('bad: still unreachable it says so and stays unconfirmed', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        const { page } = await unconfirmed(browser);
        await retry(page).click();
        await expect(page.locator('.session-user-problem', { hasText: 'Could not verify your access' }))
            .toBeVisible({ timeout: 90_000 });
        await expect(header(page)).toHaveCount(0);
    });
    test('bad: access taken away in the meantime ends as a viewer, and it says why', { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        const { page } = await unconfirmed(browser);
        await remove(`email2author/${ME}`);
        await page.unroute(DB);
        await pressUntil(page, () => expect(page.locator('.session-user-problem', { hasText: 'has not been invited' }))
            .toBeVisible({ timeout: 5000 }));
        await expect(header(page)).toHaveCount(0);
    });
});

/** A remark the database refuses, because the invite went while the page was open. */
async function refused(browser, meanwhile) {
    const it = await open(browser, { view: 'scouting', email: ME });
    await meanwhile?.(it.page);
    await openHim(it.page);
    await expect.poll(async () => (await doc('seasons/s_2026/members/all'))?.[it.uid]).toBe(true);
    await remove(`email2author/${ME}`);
    const field = await openRemarks(it.page);
    await field.fill('Refused remark');
    await field.press('Enter');
    await expect(bar(it.page)).toContainText('the database refused', { timeout: 30_000 });
    return it;
}
const stored = async () => JSON.stringify(await collectionGroup('remarks'));
const tryAgain = page => bar(page).getByRole('button', { name: 'Try again' });
const save = page => bar(page).getByRole('button', { name: 'Save to a file' });
const discard = page => bar(page).getByRole('button', { name: 'Discard them' });
const fileOf = async (page) => {
    const download = page.waitForEvent('download', { timeout: 60_000 });
    await save(page).click();
    return readFileSync(await (await download).path(), 'utf8');
};

/* SPEC §9: "A failed save is visible, never silent"; the help says to do nothing at "Saving…". */
test.describe('G6 the connection gone', () => {
    test('bad: within a minute the change is called unsaved and a file is offered', { tag: ['@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { page } = await open(browser, { view: 'scouting', email: ME });
        await openHim(page);
        await page.context().setOffline(true);
        const field = await openRemarks(page);
        await field.fill('Waiting remark');
        await field.press('Enter');
        await expect(bar(page)).toContainText('unsaved', { timeout: 60_000 });
        await expect(bar(page).getByRole('button', { name: 'Save to a file' })).toBeVisible();
    });
});

test.describe('G6a try again', () => {
    test('happy: once allowed again the change is sent', { tag: ['@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { page } = await refused(browser);
        await inviteExpert(ME);
        await tryAgain(page).click();
        await expect.poll(stored, { timeout: 30_000 }).toContain('Refused remark');
        await expect(bar(page)).toHaveCount(0);
        await expect.poll(() => queued(page)).not.toContain('Refused remark');
    });
    test('bad: still refused it stays and says so', { tag: ['@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { page } = await refused(browser);
        await tryAgain(page).click();
        await page.waitForTimeout(3000);
        await expect(bar(page)).toContainText('the database refused');
        expect(await stored()).not.toContain('Refused remark');
        expect(await queued(page)).toContain('Refused remark');
    });
    test('bad: after a reload the change is still there to send', { tag: ['@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { page } = await refused(browser);
        await page.reload();
        await inviteExpert(ME);
        await loaded(page);
        await expect(bar(page)).toBeVisible({ timeout: 60_000 });
        await tryAgain(page).click();
        await expect.poll(stored, { timeout: 30_000 }).toContain('Refused remark');
    });
});

test.describe('G6b save to a file', () => {
    /* USER_GUIDE: "changes the database refused | Press Save to a file to keep a copy". */
    test('happy: the file holds the change that was not sent', { tag: ['@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { page } = await refused(browser);
        expect(await fileOf(page)).toContain('Refused remark');
    });
    test('bad: saving does not send it or take it off the list', { tag: ['@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { page } = await refused(browser);
        await fileOf(page);
        await expect(bar(page)).toContainText('the database refused');
        expect(await stored()).not.toContain('Refused remark');
    });
    /* Without a reload the bar stays on "Saving…", which offers no file; after one the
       change is queued and the bar says "unsaved — retrying". */
    test('happy: while the change is only waiting, the file holds it', { tag: ['@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { page } = await open(browser, { view: 'scouting', email: ME });
        await openHim(page);
        await page.route(DB, route => route.abort());
        const field = await openRemarks(page);
        await field.fill('Waiting remark');
        await field.press('Enter');
        await expect(bar(page)).toContainText('Saving', { timeout: 30_000 });
        await page.waitForTimeout(2000);
        await page.reload();
        await expect(bar(page)).toContainText('unsaved', { timeout: 90_000 });
        expect(await queued(page)).toContain('Waiting remark');
        expect(await fileOf(page)).toContain('Waiting remark');
    });
    test('bad: saved twice, both are whole files and nothing changes', { tag: ['@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { page } = await refused(browser);
        for (let i = 0; i < 2; i += 1) expect(JSON.parse(await fileOf(page)).format).toBe('draftboard-session');
        await expect(bar(page)).toContainText('1 change the database refused');
    });
});

/* docs/PLAN-GOLIVE: the file lists what was not sent, and one's own import offers it again. */
test.describe('G6b the list of what was not sent', () => {
    test('happy: the file carries the waiting change in "unsent"', { tag: ['@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { page } = await refused(browser);
        const unsent = JSON.parse(await fileOf(page)).unsent;
        expect(JSON.stringify(unsent ?? null)).toContain('Refused remark');
    });
    test('bad: after 55 seconds of waiting it is called unsaved, and "Try again" is not offered', { tag: ['@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { page } = await open(browser, { view: 'scouting', email: ME });
        await openHim(page);
        await page.route(DB, route => route.abort());
        const field = await openRemarks(page);
        await field.fill('Waiting remark');
        await field.press('Enter');
        await expect(bar(page)).toContainText('DB connection lost, 1 unsaved change', { timeout: 70_000 });
        await expect(tryAgain(page)).toHaveCount(0);
    });
});

test.describe('G6c discard them', () => {
    const confirm = page => page.getByRole('button', { name: 'Discard and reload' });
    test('happy: gone, also after the access returns', { tag: ['@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { page } = await refused(browser);
        await discard(page).click();
        await confirm(page).click();
        await expect(bar(page)).toHaveCount(0, { timeout: 60_000 });
        await inviteExpert(ME);
        await page.reload();
        await loaded(page);
        await page.waitForTimeout(3000);
        expect(await stored()).not.toContain('Refused remark');
        expect(await queued(page)).not.toContain('Refused remark');
        await expect(bar(page)).toHaveCount(0);
    });
    test('bad: cancel keeps the change', { tag: ['@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { page } = await refused(browser);
        await discard(page).click();
        await page.locator('.modal-content', { has: confirm(page) }).getByRole('button', { name: 'Cancel' }).click();
        await expect(confirm(page)).toHaveCount(0);
        expect(await queued(page)).toContain('Refused remark');
        await inviteExpert(ME);
        await tryAgain(page).click();
        await expect.poll(stored, { timeout: 30_000 }).toContain('Refused remark');
    });
    test('bad: discarded in one tab, a second tab does not send it later', { tag: ['@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        let second;
        const { page } = await refused(browser, async (first) => {
            second = await first.context().newPage();
            await second.goto('/?view=scouting');
            await loaded(second, ME);
        });
        await discard(page).click();
        await confirm(page).click();
        await expect(bar(page)).toHaveCount(0, { timeout: 60_000 });
        await inviteExpert(ME);
        await page.waitForTimeout(2000);
        if (await tryAgain(second).count()) await tryAgain(second).click();
        await second.waitForTimeout(3000);
        expect(await stored()).not.toContain('Refused remark');
        expect(await queued(second)).not.toContain('Refused remark');
    });
});

test.describe('G7 the reload banner', () => {
    const banner = page => page.locator('.season-banner', { hasText: 'Could not load from the database' });
    const reloadButton = page => banner(page).getByRole('button', { name: 'Reload' });
    /** A first visit with the database out of reach. */
    async function missing(browser) {
        const context = await browser.newContext();
        const page = await context.newPage();
        await page.route(DB, route => route.abort());
        await page.goto('/?view=draft', { waitUntil: 'commit' });
        await expect(banner(page)).toBeVisible({ timeout: 90_000 });
        return page;
    }
    test('happy: once the database answers, Reload brings everything', { tag: ['@SPECS:navigation', '@GUIDE:navigation', '@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const page = await missing(browser);
        await page.unroute(DB);
        await reloadButton(page).click();
        await loaded(page);
        // The seeded draft is complete: its picks are what shows it came.
        await expect(page.getByText('Fernando Mendoza').first()).toBeVisible({ timeout: 60_000 });
        await expect(banner(page)).toHaveCount(0);
    });
    test('bad: reloaded while still out of reach, it says so again', { tag: ['@SPECS:navigation', '@GUIDE:navigation', '@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const page = await missing(browser);
        await page.evaluate(() => { window.__same = true; });
        await reloadButton(page).click();
        await page.waitForFunction(() => !window.__same, null, { timeout: 60_000 });
        await expect(banner(page)).toBeVisible({ timeout: 90_000 });
    });
    test('bad: the banner stays while something is missing, on every stage', { tag: ['@SPECS:navigation', '@GUIDE:navigation', '@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const page = await missing(browser);
        for (const name of ['Roster', 'Scouting', 'Draft Board']) {
            await tab(page, name).click();
            await expect(banner(page)).toBeVisible({ timeout: 30_000 });
        }
    });
});

/* Records no save writes: a roster row's name stops the Roster screen, a player's name the whole app. */
test.describe('G7 the error screen', () => {
    const stopped = page => page.locator('.season-banner[role="alert"]', { hasText: 'stopped working' });
    async function screen(browser) {
        const [s] = Object.entries(await collection('seasons')).find(([, x]) => x.y === 2026);
        const rows = `seasons/${s}/charts/rosterState/scopes/official/rows`;
        const all = Object.entries(await collection(rows));
        for (const [id, row] of all) {
            await put(`${rows}/${id}`, { ...row, l: { broken: 1 } });
        }
        const { page } = await open(browser);
        await tab(page, 'Roster').click();
        await expect(stopped(page)).toContainText('This screen stopped working', { timeout: 30_000 });
        return page;
    }
    test('happy: the other tabs still work', { tag: ['@SPECS:navigation', '@GUIDE:navigation', '@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const page = await screen(browser);
        await tab(page, 'UDFA').click();
        await expect(page.locator('.udfa-body')).toBeVisible();
        await expect(stopped(page)).toHaveCount(0);
    });
    test('bad: "Save to a file" gives a whole file from there', { tag: ['@SPECS:navigation', '@GUIDE:navigation', '@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const page = await screen(browser);
        const d = page.waitForEvent('download', { timeout: 60_000 });
        await stopped(page).getByRole('button', { name: 'Save to a file' }).click();
        const file = JSON.parse(readFileSync(await (await d).path(), 'utf8'));
        expect(file.format).toBe('draftboard-session');
        expect(Object.keys(file.data.players ?? {}).length).toBeGreaterThan(0);
    });
    test('bad: a fault every screen draws says so and offers a reload', { tag: ['@SPECS:navigation', '@GUIDE:navigation', '@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { page } = await open(browser);
        const [id, player] = Object.entries(await collection('players')).find(([, p]) => p.n === 'Fernando Mendoza');
        await put(`players/${id}`, { ...player, n: { first: 'x' }, m: Date.now() });
        await expect(stopped(page)).toBeVisible({ timeout: 30_000 });
        await page.evaluate(() => { window.__same = true; });
        await stopped(page).getByRole('button', { name: 'Reload' }).click();
        await page.waitForFunction(() => !window.__same, null, { timeout: 60_000 });
        await expect(stopped(page)).toBeVisible({ timeout: 60_000 });
    });
});

const moveShow = async () => {
    await put('seasons/s_2027', { y: 2027, t: 'open' });
    await put('settings/show', { s: 's_2027' });
};

test.describe('G8 passing notices', () => {
    test('happy: the notice closes', { tag: ['@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { page } = await open(browser);
        await page.waitForTimeout(2000);
        await moveShow();
        await expect(toast(page)).toContainText('The show moved to 2027', { timeout: 30_000 });
        await toast(page).getByRole('button', { name: 'Dismiss' }).click();
        // It leaves by itself after some seconds: the click has to be quicker.
        await expect(toast(page)).toHaveCount(0, { timeout: 1500 });
    });
    test('bad: a second notice replaces the first and is read', { tag: ['@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { page } = await open(browser);
        await page.waitForTimeout(2000);
        await moveShow();
        await expect(toast(page)).toContainText('The show moved to 2027', { timeout: 30_000 });
        await put('seasons/s_2028', { y: 2028, t: 'open' });
        await put('settings/show', { s: 's_2028' });
        await expect(toast(page)).toContainText('The show moved to 2028', { timeout: 30_000 });
        await expect(toast(page)).toHaveCount(1);
    });
    test('bad: changing the screen under it does not strand it', { tag: ['@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { page } = await open(browser);
        await page.waitForTimeout(2000);
        await moveShow();
        await expect(toast(page)).toBeVisible({ timeout: 30_000 });
        await tab(page, 'Roster').click();
        await expect(toast(page)).toHaveCount(0, { timeout: 15_000 });
    });
});
