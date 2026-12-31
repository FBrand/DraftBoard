/**
 * Long random runs of the official draft: rows D1 to D5 of tests/golive/INVENTORY.md. After every step the
 * picks in the database, the clock and a second person's screen are compared with what they must be.
 */
import { collection, doc, put, putAll } from '../../shared/emulator.mjs';
import { test, expect, open, pick, loaded } from '../../shared/harness';
import { more } from '../../support/header';

const LEAD = 'lead@example.com';
const OTHER = 'second@example.com';
const PICKS = [9, 29];
const season = async () => Object.entries(await collection('seasons')).find(([, s]) => s.y === 2026)[0];
const headline = page => page.locator('.pick-info:visible').first();
const available = page => page.locator('.left-panel .player-card:not(.drafted)');
const nameOf = async card => (await card.locator('.player-name').first().innerText()).trim();
const undo = page => page.getByRole('button', { name: 'Undo', exact: true });
const clock = async () => (await doc(`draft_state/${await season()}`)).value;
/** The picks written on the players: "1 Name", in order. */
const taken = async () => Object.values(await collection('players'))
    .filter(p => p.y === 2026 && p.k != null).sort((a, b) => a.k - b.k).map(p => `${p.k} ${p.n}`);
const signed = async () => Object.values(await collection('players'))
    .filter(p => p.y === 2026 && p.u === true).map(p => p.n).sort();
const stored = list => expect.poll(taken, { timeout: 30_000 }).toEqual(list);
const reload = async (page, email) => { await page.reload({ waitUntil: 'commit' }); await loaded(page, email); };
const file = (name, text) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });

/** The database alone cannot be reached; the app's own files still can. */
const DB = /127\.0\.0\.1:808\d/;
async function cutOff(page) {
    await page.route(DB, route => route.abort());
    await page.context().setOffline(true);
}
async function online(page) {
    await page.context().setOffline(false);
    await page.unroute(DB);
}
const unsaved = page => page.locator('.sync-status');
const uidOf = async email => Object.entries(await collection('authors')).find(([, a]) => a.e === email)[0];

/** The 2026 draft before its first pick, as the show's season. */
async function freshDraft() {
    const s = await season();
    await put('settings/show', { s });
    await putAll(Object.entries(await collection('players')).filter(([, p]) => p.y === 2026)
        .map(([id, p]) => [`players/${id}`,
            Object.fromEntries(Object.entries(p).filter(([k]) => !['y', 'k', 't', 'u', 'd'].includes(k)))]));
    await put(`draft_state/${s}`, { value: { currentPick: 1, ourPicksLeft: PICKS, remotePicks: [] } });
}

async function lead(browser, email = LEAD) {
    const it = await open(browser, { email });
    await more(it.page, 'Run official Draft');
    await expect(it.page.locator('.lead-control')).toHaveText('You are leading', { timeout: 30_000 });
    return it;
}

/** Makes `n` picks and returns their names. */
async function picks(page, n) {
    const names = [];
    for (let i = 1; i <= n; i++) {
        names.push(await nameOf(available(page).nth(1)));
        await pick(page);
        await expect(headline(page)).toContainText(`#${i + 1}`);
    }
    await stored(names.map((name, i) => `${i + 1} ${name}`));
    return names;
}


const SEED = Number(process.env.SEED ?? 1);
function random(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

test.beforeEach(freshDraft);

for (const seed of [SEED, SEED + 1, SEED + 2]) {
    test(`a random draft night (seed ${seed}): picks, swaps, undos, reloads, a follower`, { tag: ['@SPECS:viewer', '@GUIDE:viewer', '@SPECS:draft', '@GUIDE:draft', '@SPECS:draft-lead', '@GUIDE:draft-lead', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
        test.setTimeout(20 * 60_000);
        const rnd = random(seed);
        const { page: viewer } = await open(browser);
        const { page } = await lead(browser);
        let model = [];
        /* SPEC §10: Undo steps back through what was done, a swap included. A reload forgets the steps,
           and Undo then takes the latest pick. */
        let history = [];
        let swapped = 0;
        const steps = [];
        /* Unlike each other, so the form asks nobody "who is this?". */
        const STRANGERS = ['Ansel Quimby', 'Bartek Vondrak', 'Cosmo Ilunga', 'Dashiell Pruett', 'Evander Oyelaran', 'Fyodor Mbeki',
            'Gideon Sato', 'Horatio Nkemelu', 'Ignatius Varga', 'Jubal Ostrowski', 'Kasimir Adebayo', 'Lucan Ferreira',
            'Mordecai Lindqvist', 'Nehemiah Zulu', 'Osric Tanaka', 'Peregrine Kowal', 'Quillon Abernathy', 'Rufus Delacroix',
            'Silvanus Ngata', 'Thaddeus Mwale', 'Ulric Petrenko', 'Valentin Okonjo', 'Wendell Haruki', 'Xerxes Bramble', 'Yevgeny Castellan', 'Zephyr Ambrose'];
        const agree = async (label) => {
            const written = model.map((name, i) => `${i + 1} ${name}`);
            await expect.poll(taken, { timeout: 30_000, message: label }).toEqual(written);
            await expect.poll(async () => (await clock()).currentPick, { message: label }).toBe(model.length + 1);
            for (const screen of [page, viewer]) {
                await expect(headline(screen), label).toContainText(new RegExp(`#${model.length + 1}(?!\\d)`));
            }
            /* Nobody who holds a pick is still offered. */
            for (const name of model) await expect(viewer.locator('.left-panel .player-card:not(.drafted) .player-name', { hasText: new RegExp(`^${name}$`) }), label).toHaveCount(0);
        };
        for (let n = 1; n <= 50; n += 1) {
            const roll = rnd();
            const label = what => { steps.push(`${n}: ${what}`); return `seed ${seed}\n${steps.join('\n')}`; };
            if (roll < 0.25 && model.length) {
                await undo(page).click();
                model = history.length ? history.pop() : model.slice(0, -1);
                await agree(label('undo'));
            } else if (roll < 0.35 && model.length) {
                const at = 1 + Math.floor(rnd() * model.length);
                const name = STRANGERS[swapped % STRANGERS.length];
                swapped += 1;
                await page.getByRole('button', { name: `Swap the player at pick ${at}`, exact: true }).click();
                await page.getByLabel('Player Name', { exact: true }).fill(name);
                await page.getByLabel('Position', { exact: true }).fill('QB');
                const known = page.getByRole('option', { name: new RegExp(name) });
                if (await known.count()) await known.first().click();
                await page.getByRole('button', { name: 'Swap', exact: true }).click();
                history.push(model);
                model = model.map((old, i) => (i === at - 1 ? name : old));
                await agree(label(`swap pick ${at} for ${name}`));
            } else if (roll < 0.42) {
                await reload(page, LEAD);
                history = [];
                await expect(page.locator('.lead-control'), label('lead after a reload')).toHaveText('You are leading', { timeout: 30_000 });
                await agree(label('the lead reloads'));
            } else if (roll < 0.47) {
                await reload(viewer, null);
                await agree(label('the follower reloads'));
            } else {
                const card = available(page).nth(Math.floor(rnd() * 5));
                const name = await nameOf(card);
                await card.click();
                history.push(model);
                model = [...model, name];
                await agree(label(`pick ${name}`));
            }
        }
    });
}
