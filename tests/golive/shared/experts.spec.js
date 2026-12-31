/** Manage menu, rows M1 to M4: your name, invite, revoke and reinstate, admins. */
import { collection, doc, inviteExpert, put, putAll, remove } from '../../shared/emulator.mjs';
import { test, expect, open, loaded, sessionKept } from '../../shared/harness';
import { more, openMore, moreItem } from '../../support/header';

const ADMIN = 'boss@example.com';
const OTHER = 'other@example.com';
const DB = /127\.0\.0\.1:808\d/;
const invited = async () => Object.keys(await collection('email2author'));
const admins = async () => Object.keys(await collection('admins'));
async function cutOff(page) {
    await page.route(DB, route => route.abort());
    await page.context().setOffline(true);
}
async function online(page) {
    await page.unroute(DB);
    await page.context().setOffline(false);
}

const manage = async (page, name) => {
    await page.locator('.view-tabbar-actions .app-menu-trigger').click();
    await page.getByRole('menuitem', { name }).click();
};
const experts = page => page.locator('.modal-content.app-settings');
const row = (page, email) => experts(page).getByRole('listitem').filter({ hasText: email });
const button = (page, email, name) => row(page, email).getByRole('button', { name, exact: true });
const invite = async (page, email) => {
    await page.getByPlaceholder('expert@example.com').fill(email);
    await experts(page).locator('[type="submit"]').click();
};

async function setup() {
    const [season] = Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026);
    await put('settings/show', { s: season });
    await putAll(Object.entries(await collection('players')).filter(([, p]) => p.y === 2026)
        .map(([id, p]) => [`players/${id}`,
            Object.fromEntries(Object.entries(p).filter(([k]) => !['y', 'k', 't', 'u', 'd'].includes(k)))]));
    await put(`draft_state/${season}`, { value: { currentPick: 1, ourPicksLeft: [], remotePicks: [] } });
    await put(`admins/${ADMIN}`, { addedBy: 'test-harness' });
    await inviteExpert(OTHER);
}
/** The admin, with the list open. */
async function admin(browser) {
    const it = await open(browser, { email: ADMIN });
    await manage(it.page, /Manage Experts/);
    await expect(row(it.page, ADMIN)).toContainText('you', { timeout: 30_000 });
    return it;
}
/** The admin and the other expert, both signed in, the admin's list open. */
async function both(browser) {
    await setup();
    const other = await open(browser, { email: OTHER });
    const boss = await admin(browser);
    await expect(row(boss.page, OTHER)).toContainText('Active', { timeout: 30_000 });
    return { boss, other };
}

test.describe('M1 Your Name', () => {
    const header = page => page.locator('.session-user-name');
    const box = page => page.locator('.modal-content', { hasText: 'Your name' });
    const save = page => box(page).getByRole('button', { name: 'Save' });
    const names = async uid => [(await collection('authors'))[uid].n, (await collection('author_names'))[uid].n];

    /* PLAN-DISPLAY-NAME: the header follows at once; everybody else is shown the name. */
    test('happy: the header follows at once, and another sees the name', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        await setup();
        const other = await open(browser, { email: OTHER });
        const { page } = await open(browser, { email: ADMIN });
        await more(page, 'Run official Draft');
        await expect(other.page.locator('.lead-control')).toHaveText('Following boss', { timeout: 30_000 });
        await manage(page, 'Your Name');
        await box(page).locator('input').fill('The Boss');
        await save(page).click();
        await expect(header(page)).toHaveText('The Boss');
        await other.page.reload();
        await loaded(other.page, OTHER);
        await expect(other.page.locator('.lead-control')).toHaveText('Following The Boss', { timeout: 30_000 });
    });
    /* SPEC "Working together": "What an expert changes reaches everybody else's screen
       without anyone reloading". */
    test('happy: another person\x27s open page shows the new name without a reload', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        await setup();
        const other = await open(browser, { email: OTHER });
        const { page } = await open(browser, { email: ADMIN });
        await more(page, 'Run official Draft');
        await expect(other.page.locator('.lead-control')).toHaveText('Following boss', { timeout: 30_000 });
        await manage(page, 'Your Name');
        await box(page).locator('input').fill('The Boss');
        await save(page).click();
        await expect(header(page)).toHaveText('The Boss');
        await expect(other.page.locator('.lead-control')).toHaveText('Following The Boss', { timeout: 30_000 });
    });
    test('bad: a blank name cannot be saved', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        const { page, uid } = await open(browser, { email: OTHER });
        const before = await names(uid);
        await manage(page, 'Your Name');
        await box(page).locator('input').fill('    ');
        await expect(save(page)).toBeDisabled();
        await box(page).locator('input').press('Enter');
        await page.waitForTimeout(1500);
        expect(await names(uid)).toEqual(before);
    });
    test('bad: no more than 40 characters are taken', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        const { page, uid } = await open(browser, { email: OTHER });
        await manage(page, 'Your Name');
        await box(page).locator('input').fill('');
        await box(page).locator('input').pressSequentially('x'.repeat(45));
        await save(page).click();
        await expect.poll(() => names(uid)).toEqual(['x'.repeat(40), 'x'.repeat(40)]);
    });
    /* PLAN-DISPLAY-NAME: "a failure keeps the window open with what was typed". */
    test('bad: offline it says so, keeps the window, and nothing changes later', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in', '@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { page, uid } = await open(browser, { email: OTHER });
        const before = await names(uid);
        await manage(page, 'Your Name');
        await box(page).locator('input').fill('Never Sent');
        await cutOff(page);
        await save(page).click();
        await expect(box(page).getByRole('alert')).toBeVisible({ timeout: 90_000 });
        await expect(box(page).locator('input')).toHaveValue('Never Sent');
        await online(page);
        await page.waitForTimeout(5000);
        expect(await names(uid)).toEqual(before);
    });
});

test.describe('M2 invite an expert', () => {
    test('happy: the invited address can sign in and is an expert', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        await setup();
        const { page } = await admin(browser);
        await invite(page, 'New@Example.com');
        await expect(row(page, 'new@example.com')).toContainText('Invited', { timeout: 30_000 });
        expect((await doc('email2author/new@example.com')).invitedBy).toBe(ADMIN);
        const fresh = await open(browser);
        await fresh.page.waitForFunction(() => typeof globalThis.__testSignIn === 'function');
        // The visitor's own session first, or it replaces the one signed in here.
        await expect.poll(() => fresh.page.evaluate(sessionKept), { timeout: 30_000 }).toBe(true);
        await fresh.page.evaluate(() => globalThis.__testSignIn({ email: 'new@example.com' }));
        await expect(fresh.page.locator('.session-user-name')).toHaveText('new', { timeout: 60_000 });
    });
    test('bad: an expert who is no admin is offered nothing to invite or remove with', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        await setup();
        const { page } = await open(browser, { email: OTHER });
        await manage(page, /Manage Experts/);
        await expect(experts(page)).toContainText('Only an admin can invite or remove experts.', { timeout: 30_000 });
        await expect(page.getByPlaceholder('expert@example.com')).toHaveCount(0);
        await expect(experts(page).getByRole('button', { name: /Revoke|Reinstate|admin/i })).toHaveCount(0);
    });
    test('bad: something that is no address is not invited', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        await setup();
        const { page } = await admin(browser);
        const before = await invited();
        await invite(page, 'not an address');
        await page.waitForTimeout(2000);
        expect(await invited()).toEqual(before);
    });
    test('bad: inviting twice keeps the first invite', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        await setup();
        const { page } = await admin(browser);
        await invite(page, 'new@example.com');
        await expect(row(page, 'new@example.com')).toBeVisible({ timeout: 30_000 });
        const first = await doc('email2author/new@example.com');
        await invite(page, 'new@example.com');
        await page.waitForTimeout(2000);
        expect(await doc('email2author/new@example.com')).toEqual(first);
        await expect(row(page, 'new@example.com')).toHaveCount(1);
    });
    /* records.js: "Admin acts ... done now or not at all, never left to be sent later." */
    test('bad: offline it is refused and nobody is invited later', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in', '@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        await setup();
        const { page } = await admin(browser);
        await cutOff(page);
        await invite(page, 'late@example.com');
        await expect(experts(page).locator('.ap-error')).toContainText(/Nothing was changed|No answer|offline/i, { timeout: 90_000 });
        await online(page);
        await page.waitForTimeout(5000);
        expect(await invited()).not.toContain('late@example.com');
    });
    test('bad: an admin who loses the role with the window open loses the buttons', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        await setup();
        const { page } = await admin(browser);
        await expect(page.getByPlaceholder('expert@example.com')).toBeVisible();
        await remove(`admins/${ADMIN}`);
        await expect(page.getByPlaceholder('expert@example.com')).toHaveCount(0, { timeout: 30_000 });
        await expect(button(page, OTHER, 'Revoke')).toHaveCount(0);
    });
});

test.describe('M3 revoke and reinstate', () => {
    /* "Revoking takes effect on their next action" (the window's own text). */
    test('happy: their next action is refused, and works again once reinstated', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        const { boss, other } = await both(browser);
        const holder = async () => Object.values(await collection('draft_state')).map(d => d.o).filter(Boolean);
        await button(boss.page, OTHER, 'Revoke').click();
        await expect(row(boss.page, OTHER)).toContainText('Revoked', { timeout: 30_000 });
        expect(await invited()).not.toContain(OTHER);
        await more(other.page, 'Run official Draft');
        await other.page.waitForTimeout(5000);
        expect(await holder()).toEqual([]);
        await expect(other.page.locator('.top-panel')).not.toContainText('You are leading');
        await button(boss.page, OTHER, 'Reinstate').click();
        await expect(row(boss.page, OTHER)).toContainText('Active', { timeout: 30_000 });
        await other.page.reload();
        await loaded(other.page, OTHER);
        await more(other.page, 'Run official Draft');
        await expect.poll(holder, { timeout: 30_000 }).toEqual([other.uid]);
    });
    test('bad: nobody can revoke their own access', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        await setup();
        const { page } = await admin(browser);
        await expect(button(page, ADMIN, 'Revoke')).toHaveCount(0);
        await expect(button(page, ADMIN, 'Remove admin')).toHaveCount(0);
    });
    test('bad: somebody revoked while leading writes no more picks', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        const { boss, other } = await both(browser);
        await experts(boss.page).getByRole('button', { name: 'Done' }).click();
        await more(other.page, 'Run official Draft');
        await expect(other.page.locator('.lead-control')).toHaveText('You are leading', { timeout: 30_000 });
        const picked = async () => Object.values(await collection('players')).filter(p => p.y === 2026 && p.k != null).length;
        const before = await picked();
        await manage(boss.page, /Manage Experts/);
        await button(boss.page, OTHER, 'Revoke').click();
        await expect.poll(invited).not.toContain(OTHER);
        await other.page.locator('.left-panel .player-card:not(.drafted)').nth(1).click();
        await expect(other.page.locator('.sync-status:not(.backup-due)')).toContainText(/refused|unsaved/, { timeout: 30_000 });
        expect(await picked()).toBe(before);
    });
    test('bad: offline nothing is revoked, then or later', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in', '@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { boss } = await both(browser);
        await cutOff(boss.page);
        await button(boss.page, OTHER, 'Revoke').click();
        await expect(experts(boss.page).locator('.ap-error')).toContainText(/Nothing was changed|No answer|offline/i, { timeout: 90_000 });
        await online(boss.page);
        await boss.page.waitForTimeout(5000);
        expect(await invited()).toContain(OTHER);
    });
});

test.describe('M4 make and remove an admin', () => {
    const form = page => page.getByPlaceholder('expert@example.com');
    test('happy: the rights follow on the other one\x27s open window, both ways', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        const { boss, other } = await both(browser);
        await manage(other.page, /Manage Experts/);
        await expect(experts(other.page)).toContainText('Only an admin', { timeout: 30_000 });
        await button(boss.page, OTHER, 'Make admin').click();
        await expect.poll(admins).toContain(OTHER);
        await expect(form(other.page)).toBeVisible({ timeout: 30_000 });
        await button(boss.page, OTHER, 'Remove admin').click();
        await expect.poll(admins).not.toContain(OTHER);
        await expect(form(other.page)).toHaveCount(0, { timeout: 30_000 });
    });
    test('bad: who has only been invited can not be made an admin by a non-admin', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        await setup();
        await inviteExpert('third@example.com');
        const { page } = await open(browser, { email: OTHER });
        await manage(page, /Manage Experts/);
        await expect(row(page, 'third@example.com')).toContainText('Invited', { timeout: 30_000 });
        await expect(experts(page).getByRole('button', { name: /admin/i })).toHaveCount(0);
    });
    test('bad: removing an expert takes the admin role too, and reinstating does not bring it back', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        const { boss } = await both(browser);
        await button(boss.page, OTHER, 'Make admin').click();
        await expect.poll(admins).toContain(OTHER);
        await button(boss.page, OTHER, 'Revoke').click();
        await expect.poll(admins).not.toContain(OTHER);
        await button(boss.page, OTHER, 'Reinstate').click();
        await expect.poll(invited).toContain(OTHER);
        await boss.page.waitForTimeout(2000);
        expect(await admins()).not.toContain(OTHER);
    });
    test('bad: offline nobody becomes admin, then or later', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in', '@SPECS:saving', '@GUIDE:saving'] }, async ({ browser }) => {
        const { boss } = await both(browser);
        await cutOff(boss.page);
        await button(boss.page, OTHER, 'Make admin').click();
        await expect(experts(boss.page).locator('.ap-error')).toContainText(/Nothing was changed|No answer|offline/i, { timeout: 90_000 });
        await online(boss.page);
        await boss.page.waitForTimeout(5000);
        expect(await admins()).not.toContain(OTHER);
    });
});

/* USER_GUIDE: there is always at least one admin. */
test.describe('M3, M4 two admins at the same moment', () => {
    async function twoAdmins(browser) {
        await setup();
        await put(`admins/${OTHER}`, { addedBy: 'test-harness' });
        const other = await open(browser, { email: OTHER });
        const boss = await admin(browser);
        await manage(other.page, /Manage Experts/);
        await expect(button(boss.page, OTHER, 'Remove admin')).toBeVisible({ timeout: 30_000 });
        await expect(button(other.page, ADMIN, 'Remove admin')).toBeVisible({ timeout: 30_000 });
        return { boss, other };
    }
    /** Writes held back a moment, so that both have clicked before either has landed. */
    const slowly = page => page.route(/(Write|commit)/i, async (route) => {
        await new Promise(r => setTimeout(r, 2000));
        await route.continue().catch(() => {});
    });
    async function atOnce(boss, other, name) {
        await slowly(boss.page);
        await slowly(other.page);
        await button(boss.page, OTHER, name).click();
        await button(other.page, ADMIN, name).click();
        await boss.page.waitForTimeout(10_000);
    }
    /** Admins who are still invited: the ones who can still act. */
    const working = async () => { const who = await invited(); return (await admins()).filter(a => who.includes(a)); };

    test('bad: both remove the other as admin, one admin is left', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        const { boss, other } = await twoAdmins(browser);
        await atOnce(boss, other, 'Remove admin');
        expect(await working()).toHaveLength(1);
    });
    test('bad: both revoke the other, one admin is left', { tag: ['@SPECS:sign-in', '@GUIDE:sign-in'] }, async ({ browser }) => {
        const { boss, other } = await twoAdmins(browser);
        await atOnce(boss, other, 'Revoke');
        expect(await working()).toHaveLength(1);
    });
});
