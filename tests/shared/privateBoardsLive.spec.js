import { collection, inviteExpert, patch, put, remove } from './emulator.mjs';
import { test, expect, open, loaded, signIn } from './harness';
import { boardOption, pickBoard, showing } from '../support/header';

/** The same while everybody has their page open, which is how a show runs. */
const boardId = async slug => Object.entries(await collection('boards')).find(([, b]) => b.g === slug)[0];
const button = boardOption;

// X (L), a viewer's live view: stays until there is a backend with live data and no database.
test('a board made private leaves open pages at once, and comes back when it is public again', async ({ browser }) => {
    const ryan = await boardId('ryan');
    await inviteExpert('holder@example.com');
    await put('authors/holder-uid', { n: 'Holder', e: 'holder@example.com' });
    await patch(`boards/${ryan}`, { o: 'holder-uid', v: 'public' });
    const [{ page: viewer }, { page: expert }] = await Promise.all([
        open(browser, { view: 'scouting' }), open(browser, { view: 'scouting', email: 'other@example.com' }),
    ]);
    for (const page of [viewer, expert]) await expect(button(page, 'Ryan')).toHaveCount(1, { timeout: 30_000 });
    await pickBoard(viewer, 'Ryan');

    await patch(`boards/${ryan}`, { v: 'private' });
    for (const page of [viewer, expert]) await expect(button(page, 'Ryan')).toHaveCount(0, { timeout: 20_000 });
    // Whoever was looking at it is left with a board, not with an empty page.
    await expect(viewer.locator('.sg-row').first()).toBeVisible();

    await patch(`boards/${ryan}`, { v: 'public' });
    for (const page of [viewer, expert]) await expect(button(page, 'Ryan')).toHaveCount(1, { timeout: 20_000 });
});

// X (L): stays until there is a backend with a sign-in and no database.
test('a removed expert\'s private board is there for the others, and hidden again once they are back', async ({ browser }) => {
    const ryan = await boardId('ryan');
    await inviteExpert('leaving@example.com');
    await put('authors/leaving-uid', { n: 'Leaving', e: 'leaving@example.com' });
    await patch(`boards/${ryan}`, { o: 'leaving-uid', v: 'private' });
    const { page } = await open(browser, { view: 'scouting', email: 'stays@example.com' });
    await expect(button(page, 'Dan')).toHaveCount(1, { timeout: 30_000 });
    await page.waitForTimeout(1500);
    await expect(button(page, 'Ryan')).toHaveCount(0);

    await remove('email2author/leaving@example.com');
    await expect(button(page, 'Ryan')).toHaveCount(1, { timeout: 20_000 });
    await inviteExpert('leaving@example.com');
    await expect(button(page, 'Ryan')).toHaveCount(0, { timeout: 20_000 });
    await expect(button(page, 'Dan')).toHaveCount(1);
});

// X (L): stays until there is a backend with a sign-in and no database.
test('signing in on an open page brings one\'s private board, and signing out takes it away', async ({ browser }) => {
    const ryan = await boardId('ryan');
    const first = await open(browser, { view: 'scouting', email: 'mine@example.com' });
    await patch(`boards/${ryan}`, { o: first.uid, v: 'private' });
    await first.close();

    const { page } = await open(browser, { view: 'scouting' });
    await expect(button(page, 'Dan')).toHaveCount(1, { timeout: 30_000 });
    await expect(button(page, 'Ryan')).toHaveCount(0);
    await signIn(page, 'mine@example.com');
    await expect(button(page, 'Ryan')).toHaveCount(1, { timeout: 30_000 });
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(button(page, 'Ryan')).toHaveCount(0, { timeout: 30_000 });
    await expect(button(page, 'Dan')).toHaveCount(1);
});

// X (L): stays until there is a backend with a sign-in and no database.
test('the draft opens on one\'s own private board from its link', async ({ browser }) => {
    const ryan = await boardId('ryan');
    const { page, uid } = await open(browser, { email: 'link@example.com' });
    const [playerId, entry] = Object.entries(await collection(`boards/${ryan}/entries`)).find(([, e]) => e.r === 1);
    const { n: name } = (await collection('players'))[playerId];
    await patch(`boards/${ryan}/entries/${playerId}`, { ...entry, g: 'injury' });
    await patch(`boards/${ryan}`, { o: uid, v: 'private' });

    // The draft is over, and only the full board still shows who was taken.
    await page.evaluate(() => localStorage.setItem('draft_board_focus', 'true'));
    await page.goto(`/?view=draft&board=${ryan}`, { waitUntil: 'commit' });
    await loaded(page, 'link@example.com');
    await showing(page, 'Ryan');
    await expect(page.locator('.player-card', { hasText: name.split(' ').at(-1) }).locator('.tag-injury').first()).toBeVisible({ timeout: 20_000 });
});
