/**
 * Every kind of start against every kind of target, then long random runs: rows F3 to F5 of
 * tests/golive/INVENTORY.md. Nobody has to think of a case: after every step the whole chart is
 * compared with what it must be.
 *
 * The model says what a person means: the spot under the pointer. Gaps: the 53 keeps them, the
 * Roster closes them up in practice squad and reserve (from tidy() and its test; SPEC says nothing).
 * The runs that keep clear of the known drop faults, and of empty first spots, leave out the
 * two faults of dropaim.spec.js, so that others stay visible until those are fixed.
 *
 * Two rules of the model are what the app does, not what SPEC says: a taken spot trades places
 * (from a list, the other one goes to that list), and Roster closes gaps in practice squad and reserve.
 */
import { collection, put } from '../../shared/emulator.mjs';
import { test, expect, open, loaded } from '../../shared/harness';
import { addSpot } from '../../support/fileExtras';
import { dragTo } from '../../fast/helpers';

const ME = 'second@example.com';
/* Fixed: the same seed gives the same steps. A new one is added, never drawn at run time. */
const SEEDS = [1, 2, 3];
const season = async y => Object.entries(await collection('seasons')).find(([, s]) => s.y === y)[0];
const LISTS = ['ir', 'cuts'];

for (const [stage, view, title, PS] of [['rosterState', 'roster', 'Roster', 3], ['fa_state_v1', 'fa', 'Free Agency', 0]]) {
    test.describe(`${title}: the drag matrix`, () => {
        test.setTimeout(20 * 60_000);

        async function chart(browser) {
            const s = await season(2026);
            await put('settings/show', { s });
            const it = await open(browser, { view, email: ME });
            await it.page.setViewportSize({ width: 2400, height: 2600 });
            await addSpot(it.page);
            const base = `seasons/${s}/charts/${stage}/scopes/${it.uid}`;
            await expect.poll(async () => Object.keys(await collection(`${base}/rows`)).length, { timeout: 30_000 }).toBeGreaterThan(0);
            const rows = async () => Object.entries(await collection(`${base}/rows`)).map(([id, r]) => ({ id, ...r }))
                .sort((a, b) => (a.f === b.f ? a.order - b.order : a.f === 'offense' ? -1 : 1));
            /** Who stands where: "row:index", or "ir" / "cuts". Doubled people show both places. */
            const places = async () => {
                const found = {};
                const note = (where, slot) => { if (slot?.i) (found[slot.i] ??= []).push(where); };
                Object.entries(await collection(`${base}/rows`)).forEach(([id, r]) => (r.s ?? []).forEach((slot, n) => note(`${id}:${n}`, slot)));
                Object.entries(await collection(`${base}/bands`)).forEach(([id, d]) => Object.values(d).filter(Array.isArray)
                    .forEach(list => list.forEach(slot => note(id === 'reserve' ? 'ir' : id, slot))));
                return Object.fromEntries(Object.entries(found).map(([k, v]) => [k, v.sort().join('+')]).sort());
            };
            let seen = '';
            await expect.poll(async () => {
                const now = JSON.stringify(await places());
                const same = now === seen;
                seen = now;
                return same;
            }, { timeout: 30_000, intervals: [2000] }).toBe(true);
            const players = await collection('players');
            const family = id => players[id].n;
            return { ...it, base, rows, places, family };
        }

        const grid = (page, f) => page.locator('.roster-grid').nth(f === 'offense' ? 0 : 1);
        const column = (it, row, col) => grid(it.page, row.f).locator('.rv-pos-cell').nth(row.n)
            .locator(`xpath=following-sibling::div[${col}]`).locator('.rv-slot');
        const zone = (it, name) => it.page.locator(name === 'ir' ? '.roster-ir' : '.roster-cuts');

        /** Every spot on screen, each with its kind and who is in it. */
        function spots(rows, at) {
            const who = {};
            Object.entries(at).forEach(([id, where]) => { who[where] = id; });
            const all = [];
            const offense = rows.filter(r => r.f === 'offense').map((r, n) => ({ ...r, n }));
            const defense = rows.filter(r => r.f === 'defense').map((r, n) => ({ ...r, n }));
            for (const row of [...offense, ...defense]) {
                const taken = Object.values(at).filter(w => w.startsWith(`${row.id}:`)).map(w => Number(w.split(':')[1]));
                const add = (kind, col, index, nth) => all.push({
                    key: `${row.id}:${index}`, kind, id: who[`${row.id}:${index}`] ?? null,
                    cell: it => column(it, row, col).nth(nth),
                });
                for (let i = 0; i < row.c; i += 1) add(i === 0 ? '53 first' : i === row.c - 1 ? '53 last' : '53 middle', 1, i, i);
                if (PS) {
                    const last = Math.max(-1, ...taken.filter(i => i >= row.c && i < row.c + PS).map(i => i - row.c));
                    for (let i = 0; i < Math.min(PS, last + 2); i += 1) add('practice squad', 2, row.c + i, i);
                    const end = Math.max(-1, ...taken.filter(i => i >= row.c + PS).map(i => i - row.c - PS));
                    for (let i = 0; i <= end + 1; i += 1) add('reserve', 3, row.c + PS + i, i);
                } else {
                    const held = taken.filter(i => i >= row.c).sort((a, b) => a - b);
                    held.forEach((i, nth) => add('reserve', 2, i, nth));
                    let free = row.c;
                    while (held.includes(free)) free += 1;
                    add('reserve', 2, free, held.length);
                }
            }
            return all;
        }

        /* The Roster closes up gaps in a row's practice squad and reserve; the 53 keeps them. */
        function closedUp(at, rows) {
            if (!PS) return at;
            const next = { ...at };
            for (const row of rows) {
                for (const [first, end] of [[row.c, row.c + PS], [row.c + PS, Infinity]]) {
                    Object.entries(at).map(([id, w]) => [id, w.split(':')])
                        .filter(([, [r, i]]) => r === row.id && Number(i) >= first && Number(i) < end)
                        .sort(([, a], [, b]) => Number(a[1]) - Number(b[1]))
                        .forEach(([id], n) => { next[id] = `${row.id}:${first + n}`; });
                }
            }
            return next;
        }
        /** What the chart must be after `from` was dragged onto `to`: a taken spot trades places. */
        function after(at, from, to, rows) {
            const next = { ...at, [from.id]: to.key };
            if (to.id && !LISTS.includes(to.key)) next[to.id] = from.key;
            return closedUp(next, rows);
        }

        async function drag(it, from, to) {
            const source = LISTS.includes(from.key)
                ? zone(it, from.key).locator('.rv-slot.filled', { hasText: it.family(from.id) }).first()
                : from.cell(it);
            await dragTo(it.page, source, LISTS.includes(to.key) ? zone(it, to.key) : to.cell(it));
        }

        /** An empty spot with a player next to it, or the first of its row: the two drop faults of dropaim.spec.js. */
        const beside = (s, all) => !s.id && s.key && !LISTS.includes(s.key)
            && (s.key.split(':')[1] === '0' || all.some(o => o.id && o.key.split(':')[0] === s.key.split(':')[0]
                && Math.abs(o.key.split(':')[1] - s.key.split(':')[1]) === 1));
        const inList = (at, name) => Object.entries(at).filter(([, w]) => w === name).map(([id]) => ({ key: name, kind: name, id }));
        const pick = (list, random) => list[Math.floor(random() * list.length)];
        function random(seed) {
            let a = seed >>> 0;
            return () => {
                a = (a + 0x6D2B79F5) >>> 0;
                let t = Math.imul(a ^ (a >>> 15), 1 | a);
                t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
                return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
            };
        }

        async function step(it, at, from, to, label, steps = []) {
            const expected = after(at, from, to, await it.rows());
            steps.push(label);
            await drag(it, from, to);
            await expect.poll(it.places, { timeout: 20_000, message: steps.join('\n') }).toEqual(expected);
            return expected;
        }
        async function reloaded(it, at, label) {
            await it.page.reload();
            await loaded(it.page, ME);
            await expect(it.page.locator('.roster-grid .rv-slot.filled').first()).toBeVisible({ timeout: 45_000 });
            await it.page.waitForTimeout(2000);
            expect(await it.places(), label).toEqual(at);
        }

        for (const clear of [false, true]) test(`every kind of start onto every kind of target, empty and taken${clear ? ', clear of the known drop faults' : ''}`, { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag'] }, async ({ browser }) => {
            const it = await chart(browser);
            const rnd = random(SEEDS[0]);
            let at = await it.places();
            const starts = ['53 first', '53 middle', '53 last', ...(PS ? ['practice squad', 'ir'] : []), 'reserve', 'cuts'];
            const grids = ['53 first', '53 middle', '53 last', ...(PS ? ['practice squad'] : []), 'reserve'];
            const targets = [...grids.flatMap(k => [[k, 'empty'], [k, 'taken']]), ...(PS ? [['ir', 'list']] : []), ['cuts', 'list']];
            const missed = [];
            let done = 0;
            for (const start of starts) {
                for (const [kind, state] of targets) {
                    if (kind === start && LISTS.includes(kind)) continue;
                    const all = spots(await it.rows(), at);
                    const sources = LISTS.includes(start) ? inList(at, start) : all.filter(s => s.kind === start && s.id);
                    const from = sources.length ? pick(sources, rnd) : null;
                    const free = LISTS.includes(kind) ? [{ key: kind, kind, id: null }]
                        : all.filter(s => s.kind === kind && s.key !== from?.key && (state === 'empty') === !s.id && !(clear && beside(s, all)));
                    if (!from || !free.length) { missed.push(`${start} -> ${state} ${kind}`); continue; }
                    const to = pick(free, rnd);
                    at = await step(it, at, from, to, `${start} -> ${state} ${kind}: ${it.family(from.id)} ${from.key} to ${to.key}`);
                    done += 1;
                    if (done % 15 === 0) await reloaded(it, at, `after ${done} drags`);
                }
            }
            await reloaded(it, at, 'at the end');
            console.log(`${title}: ${done} combinations dragged; not possible on this chart: ${missed.join('; ') || 'none'}`);
        });

        for (const clear of [false, true]) for (const seed of SEEDS) {
            test(`a random run of drags and undos (seed ${seed}${clear ? ', clear of the known drop faults' : ''})`, { tag: ['@SPECS:chart-drag', '@GUIDE:chart-drag', '@SPECS:undo', '@GUIDE:undo'] }, async ({ browser }) => {
                const it = await chart(browser);
                const rnd = random(seed);
                let at = await it.places();
                const history = [];
                const steps = [];
                for (let n = 1; n <= 40; n += 1) {
                    const undo = it.page.getByRole('button', { name: 'Undo', exact: true });
                    if (history.length && rnd() < 0.2) {
                        at = history.pop();
                        steps.push(`seed ${seed} step ${n}: undo`);
                        await undo.click();
                        await expect.poll(it.places, { timeout: 20_000, message: `seed ${seed} step ${n}: undo` }).toEqual(at);
                        continue;
                    }
                    const all = spots(await it.rows(), at);
                    const filled = [...all.filter(s => s.id), ...(PS ? inList(at, 'ir') : []), ...inList(at, 'cuts')];
                    const from = pick(filled, rnd);
                    const lists = [...(PS ? ['ir'] : []), 'cuts'].filter(k => k !== from.key);
                    const to = lists.length && rnd() < 0.2 ? { key: pick(lists, rnd), id: null } : pick(all.filter(s => s.key !== from.key && !(clear && beside(s, all))), rnd);
                    history.push(at);
                    at = await step(it, at, from, to, `seed ${seed} step ${n}: ${it.family(from.id)} ${from.key} to ${to.key}`, steps);
                    if (n % 20 === 0) { await reloaded(it, at, `seed ${seed} step ${n}`); history.length = 0; }
                }
            });
        }
    });
}
