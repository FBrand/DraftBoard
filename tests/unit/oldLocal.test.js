import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fromOldLocal, isOldLocal } from '../../src/utils/oldLocal';
import { match } from '../../src/utils/matchPlayer';
import { withOwnIds } from '../../src/utils/sessionIds';
import { playerFields } from '../../src/data/fieldNames';

/** A file exported by a build of `master`, with work in it: see the file's test for what. */
const file = JSON.parse(readFileSync('tests/fixtures/sessions/master.json', 'utf8'));
const published = JSON.parse(readFileSync('public/seed-snapshot.json', 'utf8')).collections;
const names = id => published.players[id]?.n;

// The one matcher compares every player of the file with every published one.
describe('a file of the old local app', { timeout: 30_000 }, () => {
    const asked = fromOldLocal(file.data, published, 'v_me').questions;
    const registry = Object.entries(published.players).map(([id, doc]) => ({ ...playerFields.fat(doc), id }));
    /** Every question answered: the first candidate, or a new player. */
    const choices = Object.fromEntries(asked.map(q => [q.at,
        match(q, { players: registry }).matches[0]?.player.id ?? { name: q.name, position: q.position, school: q.school }]));
    const { own, drafts, settings } = fromOldLocal(file.data, published, 'v_me', choices);

    it('is told from a file of somebody\x27s own work', () => {
        expect(isOldLocal(file.data)).toBe(true);
        expect(isOldLocal({ db_own_csv_v1: '{}' })).toBe(false);
    });

    it('keeps their tag, on the published player and board', () => {
        const entries = Object.entries(own['boards/b_consensus_s_2026/entries'] ?? {});
        expect(entries.map(([id, doc]) => [names(id), doc.g])).toEqual([['Fernando Mendoza', 'avoid']]);
    });

    it('keeps their own board, as theirs, with the player they added', () => {
        const boards = Object.values(own.boards);
        expect(boards.map(b => [b.l, b.o, b.a, b.s])).toEqual([['Mine', 'v_me', 'v_me', 's_2026']]);
        expect(own.players.p_zednewco.n).toBe('Zed Newcomer');
        expect(own[`boards/${Object.keys(own.boards)[0]}/entries`].p_zednewco.r).toBe(2);
        expect(Object.keys(own.players)).toEqual(['p_zednewco']);
    });

    const slotsOf = docs => Object.values(docs).flatMap(d => d.s ?? []).filter(Boolean).length;
    const fileChart = (stage, kind) => JSON.parse(Object.entries(file.data).find(([k]) => k.endsWith(`/charts/${stage}/${kind}`))[1]);

    it('asks about those without a perfect match, and about nobody twice', () => {
        expect(asked.length).toBeGreaterThan(50);
        expect(new Set(asked.map(q => q.at)).size).toBe(asked.length);
    });

    const chartsIn = own => Object.keys(own).filter(p => p.includes('/charts/'))
        .map(p => p.split('/').filter((_, i) => i === 3 || i === 6).join(' ')).sort();

    it('takes the chart they changed, rows and reserve, and not the one as published', () => {
        const out = fromOldLocal(file.data, published, 'v_me', choices);
        expect(out.questions).toEqual([]);
        expect(chartsIn(out.own)).toEqual(['rosterState bands', 'rosterState rows']);
    });

    it('takes every place of both charts where both differ, reserve and cuts along', () => {
        // Somebody published has moved on: one free agency row is empty there.
        const moved = structuredClone(published);
        const rows = moved['seasons/s_2026/charts/fa_state_v1/scopes/official/rows'];
        Object.values(rows).find(r => r.s?.some(Boolean)).s = [];
        const out = fromOldLocal(file.data, moved, 'v_me', choices).own;
        expect(chartsIn(out)).toEqual(['fa_state_v1 bands', 'fa_state_v1 rows', 'rosterState bands', 'rosterState rows']);
        for (const [path, docs] of Object.entries(out).filter(([p]) => p.includes('/charts/'))) {
            const [, stage, kind] = /charts\/([^/]+)\/scopes\/v_me\/(rows|bands)/.exec(path);
            expect([path, slotsOf(docs)]).toEqual([path, slotsOf(fileChart(stage, kind))]);
        }
    });

    it('leaves out only the player left out, not the chart holding them', () => {
        const all = fromOldLocal(file.data, published, 'v_me', choices).own;
        const [path, docs] = Object.entries(all).find(([p]) => p.includes('rosterState') && p.endsWith('/rows'));
        const there = id => JSON.stringify(docs).includes(`"${id}"`);
        const gone = asked.find(q => there(typeof choices[q.at] === 'string' ? choices[q.at] : q.at));
        const out = fromOldLocal(file.data, published, 'v_me', { ...choices, [gone.at]: null }).own;
        expect(slotsOf(out[path])).toBe(slotsOf(docs) - 1);
    });

    it('keeps their draft, two picks', () => {
        expect(drafts.s_2026.draftedPlayers.map(p => [names(p.playerId), p.pickNumber, p.team]))
            .toEqual([['Arvell Reese', 1, 'LV'], ['Fernando Mendoza', 2, 'NYJ']]);
        expect(drafts.s_2026.currentPick).toBe(3);
    });

    it('makes nothing of what they did not change', () => {
        expect(Object.keys(own).filter(p => p.startsWith('evaluations/'))).toEqual([]);
        expect(Object.keys(own['boards/b_2026_dan/entries'] ?? {})).toEqual([]);
        expect(Object.keys(own['boards/b_2026_ryan/entries'] ?? {})).toEqual([]);
        expect(Object.keys(own.seasons ?? {})).toEqual([]);
        expect(Object.keys(settings).every(k => !k.startsWith('db_'))).toBe(true);
    });

    it('says what was taken and what was not', () => {
        expect(fromOldLocal(file.data, published, 'v_me', choices).taken).toMatch(/1 board, 1 tag.*a draft with 2 picks/);
    });

    const get = (data, key) => JSON.parse(data[key]);
    const seasonId = Object.keys(get(file.data, 'db_seasons'))[0];
    const boardOf = slug => Object.entries(get(file.data, 'db_boards')).find(([, b]) => b.g === slug)[0];
    const tags = own => Object.values(own['boards/b_consensus_s_2026/entries'] ?? {}).map(e => e.g);

    it('keeps what was changed before a season started much later', () => {
        const data = { ...file.data };
        const later = get(data, `db_seasons/${seasonId}/setup`).facts.at + 40 * 86_400_000;
        data.db_seasons = JSON.stringify({ ...get(data, 'db_seasons'), s_next: { y: 2027 } });
        data['db_seasons/s_next/setup'] = JSON.stringify({ facts: { at: later } });
        data.db_boards = JSON.stringify({ ...get(data, 'db_boards'), b_next: { g: 'consensus', l: 'Consensus', a: null, s: 's_next' } });
        data['db_boards/b_next/entries'] = JSON.stringify({ p_zednewco: { r: 1, e: later } });
        expect(tags(fromOldLocal(data, published, 'v_me').own)).toEqual(['avoid']);
    });

    it('takes a collection filled seconds after the rest as filled, not changed', () => {
        const data = { ...file.data };
        const key = `db_boards/${boardOf('dan')}/entries`;
        data[key] = JSON.stringify(Object.fromEntries(Object.entries(get(data, key)).map(([id, e]) => [id, { ...e, e: e.e + 6_000 }])));
        expect(fromOldLocal(data, published, 'v_me').own['boards/b_2026_dan/entries']).toBeUndefined();
    });

    it('takes a board as their own where two published ones share its slug', () => {
        const twin = { ...published, boards: { ...published.boards, b_2026_dan_two: published.boards.b_2026_dan } };
        const made = own => Object.values(own.boards ?? {}).map(b => b.g);
        expect(made(fromOldLocal(file.data, published, 'v_me').own)).not.toContain('dan');
        expect(made(fromOldLocal(file.data, twin, 'v_me').own)).toContain('dan');
    });

    it('takes their own chart, not the official one the file also holds', () => {
        const data = { ...file.data };
        Object.entries(file.data).filter(([k]) => k.includes('/charts/rosterState/')).forEach(([k, v]) => {
            const [chart, kind] = k.split(/\/(?=(?:rows|bands)$)/);
            delete data[k];
            data[`${chart}/scopes/local/${kind}`] = v;
            data[`${chart}/scopes/official/${kind}`] = '{}';
        });
        expect(chartsIn(fromOldLocal(data, published, 'v_me', choices).own)).toEqual(['rosterState bands', 'rosterState rows']);
    });

    const faRows = () => Object.keys(file.data).find(k => k.endsWith('/charts/fa_state_v1/rows'));
    const firstRow = rows => Object.values(rows)[0];
    it.each([
        ['a row renamed', rows => { firstRow(rows).l = 'XX'; }],
        ['an empty row added', rows => { rows['O-XX-9'] = { order: 99, l: 'XX', c: 1, f: 'offense', s: [] }; }],
        ['a row\x27s spots changed', rows => { firstRow(rows).c += 1; }],
        ['the rows reordered', rows => { firstRow(rows).order += 50; }],
    ])('takes a chart whose layout they changed: %s', (_, change) => {
        const rows = get(file.data, faRows());
        change(rows);
        const data = { ...file.data, [faRows()]: JSON.stringify(rows) };
        expect(chartsIn(fromOldLocal(data, published, 'v_me', choices).own)).toContain('fa_state_v1 rows');
    });

    it('takes a merged-away record for nobody', () => {
        const merged = structuredClone(published);
        const [id, doc] = Object.entries(merged.players).find(([, p]) => p.n === 'Fernando Mendoza');
        merged.players.p_twin = { ...doc, g: id };
        expect(fromOldLocal(file.data, merged, 'v_me').questions.map(q => q.name)).not.toContain('Fernando Mendoza');
    });

    /** As master stores what was typed under "+ Add Players", until a later load makes a record. */
    const typed = (...players) => {
        const season = Object.keys(get(file.data, 'db_seasons'))[0];
        return { ...file.data, [`db_seasons/${season}/stages`]: JSON.stringify({ prospects_v1: { value: {
            version: 1, edits: [], hidden: [],
            players: players.map(p => ({ ...p, addedBy: null, createdAt: '2026-01-02T00:00:00.000Z' })),
        } } }) };
    };

    it('asks about a player typed in and never ranked, and takes them into that season', () => {
        const data = typed({ name: 'Typed Inprospect', position: 'WR', school: 'Nowhere' });
        const asking = fromOldLocal(data, published, 'v_me', choices).questions;
        expect(asking.map(q => q.name)).toEqual(['Typed Inprospect']);
        const [{ at, name, position, school }] = asking;
        const out = fromOldLocal(data, published, 'v_me', { ...choices, [at]: { name, position, school } });
        expect(out.own.players[at].n).toBe('Typed Inprospect');
        expect(out.added).toEqual({ s_2026: [at] });
    });

    it('takes a published player typed in where that season lacks them, and leaves a left-out one', () => {
        const [id, doc] = Object.entries(published.players).find(([, p]) => p.n === 'Fernando Mendoza');
        const data = typed({ name: doc.n, position: doc.p, school: doc.s });
        expect(fromOldLocal(data, published, 'v_me', choices).added).toEqual({});
        const without = structuredClone(published);
        without.players[id].i = [];
        expect(fromOldLocal(data, without, 'v_me', choices).added).toEqual({ s_2026: [id] });
        const gone = typed({ name: 'Typed Inprospect', position: 'WR', school: 'Nowhere' });
        const [q] = fromOldLocal(gone, published, 'v_me', choices).questions;
        expect(fromOldLocal(gone, published, 'v_me', { ...choices, [q.at]: null }).added).toEqual({});
    });

    it('lists what they corrected on a player, and nothing they did not', () => {
        const data = { ...file.data };
        const players = get(data, 'db_players');
        // One as the old app filled it: stamped first, and published under the same name.
        const [id, doc] = Object.entries(players).sort(([, x], [, y]) => x.e - y.e)
            .find(([, p]) => Object.values(published.players).filter(q => q.n === p.n && q.s === p.s).length === 1);
        const later = Math.max(...Object.values(players).map(p => p.e ?? 0)) + 90_000;
        const there = Object.keys(published.players).find(k => published.players[k].n === doc.n);
        const corrected = () => fromOldLocal(data, published, 'v_me', choices).corrections.filter(c => c.id === there);
        data.db_players = JSON.stringify({ ...players, [id]: { ...doc, m: 9.5 } });
        expect(corrected()).toEqual([]);
        data.db_players = JSON.stringify({ ...players, [id]: { ...doc, m: 9.5, e: later } });
        expect(corrected()).toEqual([{ id: there, name: doc.n, changes: { athleticMatrixTotal: 9.5 }, was: { athleticMatrixTotal: null } }]);
    });

    const stage = state => {
        const season = Object.keys(get(file.data, 'db_seasons'))[0];
        return { ...file.data, [`db_seasons/${season}/stages`]: JSON.stringify({ prospects_v1: { value: {
            version: 1, players: [], edits: [], hidden: [], ...state,
        } } }) };
    };
    const mendoza = () => Object.entries(published.players).find(([, p]) => p.n === 'Fernando Mendoza');

    it('offers who they removed by name, asking where the name is not certain', () => {
        const [id, doc] = mendoza();
        const sure = stage({ hidden: [{ name: doc.n, position: doc.p, school: doc.s }] });
        expect(fromOldLocal(sure, published, 'v_me', choices).removed).toEqual({ s_2026: [{ id, name: doc.n }] });
        const off = stage({ hidden: [{ name: 'Fernando Mendosa', position: doc.p, school: doc.s }] });
        const asking = fromOldLocal(off, published, 'v_me', choices);
        const [q] = asking.questions;
        expect([q.name, asking.removed]).toEqual(['Fernando Mendosa', {}]);
        const out = fromOldLocal(off, published, 'v_me', { ...choices, [q.at]: id });
        expect([out.removed.s_2026.map(p => p.id), out.own.players?.[q.at]]).toEqual([[id], undefined]);
    });

    it('asks nothing about a removed player nobody published resembles', () => {
        const data = stage({ hidden: [{ name: 'Zz Qqq', position: 'P', school: 'Nowhere' }] });
        const out = fromOldLocal(data, published, 'v_me', choices);
        expect([out.questions, out.removed]).toEqual([[], {}]);
    });

    it('never offers a blank in the file over a published value', () => {
        const players = get(file.data, 'db_players');
        const [id] = mendoza();
        const later = Math.max(...Object.values(players).map(p => p.e ?? 0)) + 90_000;
        const at = Object.keys(players).find(k => players[k].n === 'Fernando Mendoza');
        const scored = structuredClone(published);
        scored.players[id].m = 8;
        const data = { ...file.data, db_players: JSON.stringify({ ...players, [at]: { ...players[at], m: null, e: later } }) };
        expect(fromOldLocal(data, scored, 'v_me', choices).corrections.filter(c => c.id === id)).toEqual([]);
    });

    it('offers no correction for a player answered as new', () => {
        const data = { ...file.data };
        const players = get(data, 'db_players');
        const later = Math.max(...Object.values(players).map(p => p.e ?? 0)) + 90_000;
        const at = asked[0].at;
        data.db_players = JSON.stringify({ ...players, [at]: { ...players[at], m: 9.5, e: later } });
        const asNew = { ...choices, [at]: { name: asked[0].name, position: asked[0].position, school: asked[0].school } };
        const scored = out => out.corrections.filter(c => c.changes.athleticMatrixTotal === 9.5);
        expect(scored(fromOldLocal(data, published, 'v_me', asNew))).toEqual([]);
    });

    it('asks once about a person it also names without an id, and stores the answer', () => {
        const data = { ...file.data };
        const key = Object.keys(data).find(k => k.endsWith('/charts/rosterState/rows'));
        const rows = get(data, key);
        const slot = Object.values(rows).flatMap(r => r.s).find(s => s?.n?.endsWith('Nygra'));
        const { i: held } = slot;
        slot.n = get(data, 'db_players')[held].n;
        delete slot.i;
        data[key] = JSON.stringify(rows);
        const named = JSON.parse(withOwnIds(JSON.stringify({ format: 'draftboard-session', version: 1, data }))).data;
        const { [held]: _open, ...rest } = choices;
        const asking = fromOldLocal(named, published, 'v_me', rest).questions;
        expect(asking.filter(q => q.name.endsWith('Nygra')).map(q => q.at)).toEqual([held]);
        const out = fromOldLocal(named, published, 'v_me', choices).own;
        const taken = out['seasons/s_2026/charts/rosterState/scopes/v_me/rows'];
        expect(Object.values(taken).flatMap(r => r.s).filter(Boolean).map(s => s.i)).toContain(choices[held]);
    });

    it('takes a board rewritten in one go a day later as theirs, all of it', () => {
        const data = { ...file.data };
        const key = `db_boards/${boardOf('dan')}/entries`;
        data[key] = JSON.stringify(Object.fromEntries(Object.entries(get(data, key)).map(([id, e]) => [id, { ...e, e: e.e + 86_400_000 }])));
        // What differs from today's published board is what is theirs.
        expect(Object.keys(fromOldLocal(data, published, 'v_me').own['boards/b_2026_dan/entries'] ?? {}).length).toBeGreaterThan(100);
    });

    it('takes a ranking or tag they cleared as their change', () => {
        const data = { ...file.data };
        const key = `db_boards/${boardOf('dan')}/entries`;
        const [id, entry] = Object.entries(get(data, key)).find(([, e]) => e.r != null);
        const { r: _round, i: _tier, ...cleared } = entry;
        data[key] = JSON.stringify({ ...get(data, key), [id]: { ...cleared, e: entry.e + 90_000 } });
        expect(Object.values(fromOldLocal(data, published, 'v_me').own['boards/b_2026_dan/entries'] ?? {}).map(e => e.r)).toEqual([null]);
    });

    it('makes no players of those renamed since, whom they never touched', () => {
        const renamed = structuredClone(published);
        Object.values(renamed.players).filter(p => ['Arvell Reese', 'Caleb Downs'].includes(p.n)).forEach((p) => { p.n = `${p.n} Junior Renamed`; });
        const { own } = fromOldLocal(file.data, renamed, 'v_me');
        expect(Object.values(own.players).map(p => p.n)).not.toContain('Caleb Downs');
        for (const path of ['boards/b_2026_dan/entries', 'boards/b_2026_ryan/entries']) expect(own[path]).toBeUndefined();
    });
});
