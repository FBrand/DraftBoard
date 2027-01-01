/**
 * Ways of bringing players in: rows S13, T1, T2 and F8 of tests/golive/INVENTORY.md
 * (CSV into Add Players, the templates, position suggestions and Enter, a pasted depth chart).
 */
import { readFileSync } from 'node:fs';
import { collection, put } from '../../shared/emulator.mjs';
import { test, expect, open } from '../../shared/harness';
import { more } from '../../support/header';

const ME = 'second@example.com';
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const modal = page => page.locator('.modal-content.add-prospects');
const items = page => modal(page).locator('.ap-item');
const names = page => modal(page).getByPlaceholder('Player name');
const csv = (name, text) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
const count = async () => Object.keys(await collection('players')).length;
const called = async name => Object.values(await collection('players')).filter(p => p.n === name);
const downloaded = async (page, act) => {
    const wait = page.waitForEvent('download');
    await act();
    return readFileSync(await (await wait).path(), 'utf8');
};

async function expert(browser, view = 'scouting') {
    await put('settings/show', { s: await season() });
    const it = await open(browser, { view, email: ME });
    await it.page.setViewportSize({ width: 1900, height: 1300 });
    await it.page.waitForTimeout(3000);
    return it;
}
async function adding(browser) {
    const it = await expert(browser);
    await more(it.page, 'New Board');
    await it.page.getByLabel('Board Name').fill('Mine');
    await it.page.getByRole('button', { name: 'Create Board', exact: true }).click();
    await expect(it.page.locator('.new-board')).toHaveCount(0, { timeout: 30_000 });
    await it.page.waitForTimeout(3000);
    await it.page.getByRole('button', { name: '+ Add Players' }).click();
    return { ...it, size: await count() };
}
const upload = (page, text) => modal(page).locator('input[type=file]').setInputFiles(csv('players.csv', text));
const confirm = async (page) => {
    await modal(page).getByRole('button', { name: /^Add \d+ to board/ }).click();
    await expect(modal(page)).toHaveCount(0, { timeout: 30_000 });
};
const TWO = 'name,position,school\nAnsel Quimby,QB,Nowhere State\nBerta Zumthor,WR,Elsewhere\n';

test.describe('S13 CSV into Add Players', () => {
    test('S13 happy: the file is reviewed first and then added once', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players', '@SPECS:files', '@GUIDE:files'] }, async ({ browser }) => {
        const it = await adding(browser);
        await upload(it.page, TWO);
        await expect(items(it.page)).toHaveCount(2);
        expect(await count()).toBe(it.size);
        await confirm(it.page);
        await expect.poll(count, { timeout: 30_000 }).toBe(it.size + 2);
    });
    for (const [what, text] of [['an empty file', ''], ['only headings', 'name,position,school\n'],
        ['a file that is not a list', '{"a":1}'], ['a web page', '<html><body>nothing</body></html>']]) {
        test(`S13 bad: ${what} adds nobody and says so`, { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players', '@SPECS:files', '@GUIDE:files'] }, async ({ browser }) => {
            const it = await adding(browser);
            await upload(it.page, text);
            await expect(modal(it.page)).toContainText(/No players found/);
            await expect(items(it.page)).toHaveCount(0);
            expect(await count()).toBe(it.size);
        });
    }
    test('S13 bad: the same file a second time makes nobody twice', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players', '@SPECS:files', '@GUIDE:files'] }, async ({ browser }) => {
        const it = await adding(browser);
        await upload(it.page, TWO);
        await confirm(it.page);
        await expect.poll(count, { timeout: 30_000 }).toBe(it.size + 2);
        await it.page.waitForTimeout(3000);
        await it.page.getByRole('button', { name: '+ Add Players' }).click();
        await upload(it.page, TWO);
        await expect(items(it.page)).toHaveCount(2);
        await confirm(it.page);
        await it.page.waitForTimeout(5000);
        expect(await count()).toBe(it.size + 2);
    });
});

test.describe('T1 templates', () => {
    test('T1 happy: the Add Players template, filled in, imports', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players', '@SPECS:files', '@GUIDE:files'] }, async ({ browser }) => {
        const it = await adding(browser);
        const head = await downloaded(it.page, () => modal(it.page).getByRole('button', { name: 'CSV template' }).click());
        const columns = head.trim().split(',');
        const line = columns.map(c => ({ name: 'Ansel Quimby', position: 'QB', school: 'Nowhere State' }[c.trim().toLowerCase()] ?? '')).join(',');
        await upload(it.page, `${head.trim()}\n${line}\n`);
        await expect(items(it.page)).toHaveCount(1);
        await confirm(it.page);
        await expect.poll(async () => (await called('Ansel Quimby')).length, { timeout: 30_000 }).toBe(1);
    });
    for (const [view, title] of [['roster', 'Roster'], ['fa', 'Free Agency']]) {
        test(`T1 happy: the ${title} template downloads with its headings`, { tag: ['@SPECS:add-players', '@GUIDE:add-players', '@SPECS:files', '@GUIDE:files'] }, async ({ browser }) => {
            const { page } = await expert(browser, view);
            const text = await downloaded(page, () => more(page, 'Download CSV Template'));
            expect(text.split('\n')[0].toLowerCase()).toContain('position');
            expect(await downloaded(page, () => more(page, 'Download CSV Template'))).toBe(text);
        });
        test(`T1 bad: the ${title} template imported as it comes changes nothing without a yes`, { tag: ['@SPECS:add-players', '@GUIDE:add-players', '@SPECS:files', '@GUIDE:files'] }, async ({ browser }) => {
            const { page } = await expert(browser, view);
            const text = await downloaded(page, () => more(page, 'Download CSV Template'));
            const cards = () => page.locator('.roster-grid .rv-slot.filled').allInnerTexts();
            const before = await cards();
            const chooser = page.waitForEvent('filechooser');
            await more(page, view === 'roster' ? 'Import Roster CSV' : 'Import Candidates CSV');
            await (await chooser).setFiles(csv('template.csv', text));
            await page.waitForTimeout(4000);
            expect(await cards()).toEqual(before);
        });
    }
});

test.describe('T2 suggestions and Enter', () => {
    const position = page => modal(page).getByPlaceholder('e.g. EDGE').first();
    test('T2 happy: positions players already play are suggested', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const it = await adding(browser);
        await position(it.page).click();
        const list = await position(it.page).getAttribute('list');
        await expect(it.page.locator(`[id="${list}"] option[value="QB"]`)).toHaveCount(1);
    });
    test('T2 happy: Enter goes to the next line, and on an empty one to the review', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const it = await adding(browser);
        await names(it.page).first().fill('Ansel Quimby');
        await names(it.page).first().press('Enter');
        await expect(names(it.page).nth(1)).toBeFocused();
        await names(it.page).nth(1).press('Enter');
        await expect(items(it.page)).toHaveCount(1);
    });
    test('T2 bad: a position nobody plays is taken as typed', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const it = await adding(browser);
        await names(it.page).first().fill('Ansel Quimby');
        await position(it.page).fill('GUNNER');
        await modal(it.page).getByRole('button', { name: /^Review/ }).click();
        await confirm(it.page);
        await expect.poll(async () => (await called('Ansel Quimby')).map(p => JSON.stringify(p)).join(), { timeout: 30_000 }).toContain('GUNNER');
    });
    test('T2 bad: Enter on the first, empty line adds nobody and says why', { tag: ['@SPECS:boards', '@GUIDE:boards', '@SPECS:add-players', '@GUIDE:add-players'] }, async ({ browser }) => {
        const it = await adding(browser);
        await names(it.page).first().press('Enter');
        await expect(modal(it.page)).toContainText('Add at least one player');
        expect(await count()).toBe(it.size);
    });
});

const table = rows => `<table class="table-bordered"><tr><th>Pos</th><th>No</th><th>Player 1</th></tr>${rows}</table>`;
const line = (pos, name) => `<tr><td>${pos}</td><td>1</td><td><a>${name}</a></td></tr>`;
const SOURCE = table(line('QB', 'Quimby, Aldo')) + table(line('LB', 'Harrowgate, Brice')) + table(line('PT', 'Nobody, Norbert'));

test.describe('F8 pasted depth chart', () => {
    const paste = async (page, text) => {
        await more(page, 'Paste Depth Chart Source');
        await page.locator('textarea.roster-paste-textarea').fill(text);
        await page.getByRole('button', { name: 'Process' }).click();
    };
    const cards = page => page.locator('.roster-grid .rv-slot.filled').allInnerTexts();

    test('F8 happy: reviewed first, then on the chart and there after a reload', { tag: ['@SPECS:files', '@GUIDE:files'] }, async ({ browser }) => {
        const { page } = await expert(browser, 'roster');
        const size = await count();
        await paste(page, SOURCE);
        await expect(items(page)).toHaveCount(3);
        expect(await count()).toBe(size);
        await modal(page).getByRole('button', { name: 'Import', exact: true }).click();
        await expect(page.locator('.roster-body')).toContainText('Aldo Quimby', { timeout: 30_000 });
        await page.waitForTimeout(4000);
        await page.reload();
        await expect(page.locator('.roster-body')).toContainText('Aldo Quimby', { timeout: 45_000 });
    });
    test('F8 bad: text that is no depth chart says so and changes nothing', { tag: ['@SPECS:files', '@GUIDE:files'] }, async ({ browser }) => {
        const { page } = await expert(browser, 'roster');
        const before = await cards(page);
        await paste(page, 'just some words');
        await expect(page.locator('body')).toContainText('Could not parse');
        expect(await cards(page)).toEqual(before);
    });
    test('F8 bad: cancelled at the review, nothing changes', { tag: ['@SPECS:files', '@GUIDE:files'] }, async ({ browser }) => {
        const { page } = await expert(browser, 'roster');
        const before = await cards(page);
        const size = await count();
        await paste(page, SOURCE);
        await expect(items(page)).toHaveCount(3);
        await modal(page).locator('.close-button').click();
        await page.waitForTimeout(3000);
        expect(await cards(page)).toEqual(before);
        expect(await count()).toBe(size);
    });
});

test.describe('F8b the spot chosen in a review', () => {
    const tags = { tag: ['@SPECS:files', '@GUIDE:files', '@SPECS:chart-rows', '@GUIDE:chart-rows'] };
    const spot = page => items(page).first().locator('select:has(option:text-is("— where he lines up —"))');
    /* A row of the chart that is not the one the file names. */
    const another = async page => {
        const now = await spot(page).inputValue();
        return (await spot(page).locator('option').evaluateAll(o => o.map(x => x.value))).find(v => v && v !== now && !/QB/.test(v));
    };
    const reviewed = async browser => {
        const { page } = await expert(browser, 'roster');
        await more(page, 'Paste Depth Chart Source');
        await page.locator('textarea.roster-paste-textarea').fill(table(line('QB', 'Quimby, Aldo')));
        await page.getByRole('button', { name: 'Process' }).click();
        await expect(items(page)).toHaveCount(1);
        return page;
    };
    const importing = async page => {
        await modal(page).getByRole('button', { name: 'Import', exact: true }).click();
        await expect(modal(page)).toHaveCount(0, { timeout: 30_000 });
        await page.waitForTimeout(3000);
    };
    const rowOf = page => page.evaluate(() => {
        const slot = [...document.querySelectorAll('.roster-grid .rv-slot.filled')].find(s => s.textContent.includes('Quimby'));
        if (!slot) return null;
        let cell = slot.closest('.roster-grid > *');
        while (cell && !cell.classList.contains('rv-pos-cell')) cell = cell.previousElementSibling;
        return cell?.textContent ?? null;
    });
    test('happy: the chosen row is where the player lands', tags, async ({ browser }) => {
        const page = await reviewed(browser);
        const other = await another(page);
        await spot(page).selectOption(other);
        /* A quarterback is offered his own row and the three specialists'. */
        expect(other).toBe('P');
        await importing(page);
        await expect.poll(() => page.locator('.roster-body').innerText(), { timeout: 30_000 }).toMatch(/PUNTER\s+Aldo/i);
    });
    test('bad: left as it is, the row of the file is taken', tags, async ({ browser }) => {
        const page = await reviewed(browser);
        await importing(page);
        expect(await rowOf(page)).toContain('QB');
    });
    test('bad: chosen and then Cancel puts nobody on the chart', tags, async ({ browser }) => {
        const page = await reviewed(browser);
        await spot(page).selectOption(await another(page));
        await modal(page).getByRole('button', { name: 'Cancel' }).click();
        await page.waitForTimeout(2000);
        expect(await rowOf(page)).toBeNull();
    });
});
