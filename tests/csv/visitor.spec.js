import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { errorsOf, example, loaded, manage, open, serve } from './helpers';
import { board, pickBoard, more, ownBoard, switcher } from '../support/header';
import { inStore } from '../support/kept';

/** The CSV version as somebody sees it: docs/PLAN-CSV-2026-12-25.md. */
test('the folder is what a visitor sees, and nobody signs in', async ({ page }) => {
    const errors = errorsOf(page);
    await open(page, 'scouting');
    await expect(board(page).locator('.switcher-btn')).toHaveText(['Consensus', 'Dan', 'Ryan']);
    await expect(page.locator('.sg-row', { hasText: 'Fernando Mendoza' }).first()).toBeVisible();
    await pickBoard(page, 'Dan');
    await expect(page.locator('.sg-row').first()).toBeVisible();

    await open(page, 'roster');
    await expect(page.locator('.rv-slot.filled', { hasText: 'Patrick Mahomes' })).toBeVisible();
    await expect(switcher(page, 'Whose roster').locator('.switcher-btn')).toHaveText(['Yours', 'Official']);

    await open(page, 'fa');
    await expect(page.locator('.rv-slot.filled').first()).toBeVisible();
    await open(page, 'udfa');
    await open(page, 'draft');
    await expect(page.locator('.pick-section')).toContainText('DRAFT COMPLETE');

    await expect(page.getByRole('button', { name: /Sign in/ })).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('a visitor\x27s roster stays in this browser, over files that are not written', async ({ page, browser }) => {
    await open(page, 'roster');
    const count = page.locator('.rv-pos-ctrl').first();
    await expect(count).toContainText('2');
    await count.getByRole('button', { name: '+' }).click();
    await expect(count).toContainText('3');
    await expect(page.locator('.official-bar')).toContainText('Your own');
    await page.reload();
    await loaded(page);
    await expect(page.locator('.rv-pos-ctrl').first()).toContainText('3');
    expect(await page.evaluate(() => Object.keys({ ...window.localStorage }).length)).toBeGreaterThan(0);

    const context = await browser.newContext();
    const other = await context.newPage();
    await open(other, 'roster');
    await expect(other.locator('.rv-pos-ctrl').first()).toContainText('2');
    await context.close();
});

test('a visitor drafts on their own from where the file stands', async ({ page }) => {
    const files = example();
    // Two picks in, ours at 9 and 29: a draft that is running.
    const [head, ...lines] = files['2026/picks.csv'].split('\n').filter(l => l && !l.startsWith('#'));
    files['2026/picks.csv'] = ['# OurPicksLeft: 9,29', head, ...lines.slice(0, 2)].join('\n');
    await serve(page, files);
    await page.clock.install();
    await open(page, 'draft');
    const headline = page.locator('.pick-section');
    await expect(headline).toContainText('#3');
    // Timers stand still from here: a card held for a moment stays held.
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));

    // Following: nothing is drafted by clicking, and the card takes the next click.
    const someone = () => page.locator('.left-panel .player-card:not(.drafted)').nth(1);
    await someone().click();
    await expect(headline).toContainText('#3');

    await more(page, 'Run private Draft');
    await loaded(page);
    await someone().click();
    await expect(headline).toContainText('#4');
    await page.reload();
    await loaded(page);
    await expect(headline).toContainText('#4');
});

test('an older season is there to look at', async ({ page }) => {
    const files = example();
    files['2027/boards/dan.csv'] = 'id,name,position,school,round,tier\n,Next Year,QB,Iowa,1,1\n';
    await serve(page, files);
    await open(page, 'scouting');
    await expect(page.locator('.sg-row', { hasText: 'Next Year' }).first()).toBeVisible();
    await expect(page.locator('.sg-row', { hasText: 'Fernando Mendoza' })).toHaveCount(0);

    await manage(page, /Seasons/);
    await expect(page.locator('.season-row')).toHaveCount(2);
    await expect(page.getByRole('button', { name: 'Roll over' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Make it the show/i })).toHaveCount(0);
    await page.locator('.season-row', { hasText: '2026' }).getByRole('button').first().click();
    await loaded(page);
    await expect(page.locator('.season-banner')).toContainText('2026');
    await expect(page.locator('.sg-row', { hasText: 'Fernando Mendoza' }).first()).toBeVisible();
});

test('what is wrong in the files is listed with file and line', async ({ page }) => {
    await serve(page, {
        // As a German Excel writes it.
        '2026/boards/consensus.csv': 'id;name;position;school;round;tier\n;Al Ray;QB;Iowa;1;1\n;;WR;Iowa;1;2\n;Al Ray;QB;Iowa;1;3\n',
    }, { listed: ['2026/boards/gone.csv'] });
    await open(page, 'scouting');
    await expect(page.locator('.sg-row', { hasText: 'Al Ray' })).toHaveCount(1);
    await manage(page, /Data problems/);
    const list = page.locator('.data-problems li');
    await expect(list).toHaveText([
        /gone\.csv: Could not be read/,
        /consensus\.csv, line 3: A row without a name/,
        /consensus\.csv, line 4: Al Ray is in this file twice/,
    ]);
});

test('says so when the data cannot be read at all', async ({ page }) => {
    await page.route('**/data/**', route => route.fulfill({ status: 500, body: '' }));
    await page.goto('/?view=draft');
    await expect(page.getByRole('alert')).toContainText('Could not read the data', { timeout: 30_000 });
});

/** What the app exports, put into the folder, shows the same. */
test('an export dropped into the folder shows the same', async ({ page }) => {
    const saved = async (item) => {
        const download = page.waitForEvent('download');
        await more(page, item);
        const file = await download;
        return { name: file.suggestedFilename(), text: readFileSync(await file.path(), 'utf8') };
    };
    const names = locator => locator.allInnerTexts().then(list => list.map(t => t.replace(/\s+/g, ' ').trim()));

    await open(page, 'scouting');
    await expect(page.locator('.sg-row').first()).toBeVisible();
    const consensus = await saved(/Export Board CSV/);
    await pickBoard(page, 'Dan');
    await expect(page.locator('.sg-row').first()).toBeVisible();
    const ranked = await names(page.locator('.left-panel .player-card'));
    const dan = await saved(/Export Board CSV/);
    expect(dan.name).toBe('rankings_dan.csv');

    await open(page, 'roster');
    await expect(page.locator('.rv-slot.filled').first()).toBeVisible();
    const onRoster = await names(page.locator('.rv-slot.filled'));
    const roster = await saved(/Export Roster CSV/);
    await open(page, 'fa');
    await expect(page.locator('.rv-slot.filled').first()).toBeVisible();
    const inFa = await names(page.locator('.rv-slot.filled'));
    const fa = await saved(/Export Candidates CSV/);
    await open(page, 'draft');
    const picks = await saved(/Export Picks/);
    const yours = await names(page.locator('.bottom-panel .player-card'));

    await serve(page, {
        '2026/boards/rankings_consensus.csv': consensus.text,
        '2026/boards/rankings_dan.csv': dan.text,
        '2026/roster.csv': roster.text,
        '2026/fa_candidates.csv': fa.text,
        '2026/picks.csv': picks.text,
    });
    await open(page, 'scouting');
    await expect(board(page).locator('.switcher-btn')).toHaveText(['Consensus', 'Dan']);
    await pickBoard(page, 'Dan');
    await expect(page.locator('.sg-row').first()).toBeVisible();
    expect(await names(page.locator('.left-panel .player-card'))).toEqual(ranked);
    await open(page, 'roster');
    await expect(page.locator('.rv-slot.filled').first()).toBeVisible();
    expect(await names(page.locator('.rv-slot.filled'))).toEqual(onRoster);
    await open(page, 'fa');
    await expect(page.locator('.rv-slot.filled').first()).toBeVisible();
    expect(await names(page.locator('.rv-slot.filled'))).toEqual(inFa);
    await open(page, 'draft');
    await expect.poll(() => names(page.locator('.bottom-panel .player-card'))).toEqual(yours);
});

test('a visitor\x27s tag stays in this browser', async ({ page }) => {
    await open(page, 'scouting');
    // The files' boards are not theirs to tag: a copy is.
    await page.locator('.sg-row', { hasText: 'Fernando Mendoza' }).first().click();
    await expect(page.locator('.side-panel.right-panel .scouting-tag-btn')).toHaveCount(0);
    await page.locator('.sg-row', { hasText: 'Fernando Mendoza' }).first().click();
    await ownBoard(page);
    const row = () => page.locator('.sg-row', { hasText: 'Fernando Mendoza' }).first();
    const avoid = () => page.locator('.side-panel.right-panel .scouting-tag-btn', { hasText: 'Avoid' });
    await row().click();
    await avoid().click();
    await expect(avoid()).toHaveClass(/active/);
    await expect(row().getByTitle('Avoid')).toBeVisible();
    await page.reload();
    await loaded(page);
    await expect(row().getByTitle('Avoid')).toBeVisible();
});

test('a draft that cannot be read is not written over', async ({ page }) => {
    // As a page leaves a change the database had not confirmed: it is taken up at the next start.
    await page.addInitScript(() => {
        if (sessionStorage.getItem('seeded')) return;
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem('note_seed', JSON.stringify([{ key: ['draft', 's_2026', ''], v: 1,
            doc: { on: true, draftedPlayers: [null], ourPicksLeft: [1], currentPick: 1 } }]));
    });
    await open(page, 'draft');
    await expect(page.getByText('The draft could not be read')).toBeVisible();
    const held = () => inStore(page, () => localStorage.getItem('own_draft_s_2026'));
    const before = await held();
    expect(before).toContain('[null]');
    await page.locator('.left-panel .player-card').first().click();
    await page.waitForTimeout(500);
    expect(await held()).toBe(before);
});
