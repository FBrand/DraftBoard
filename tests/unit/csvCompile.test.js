import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { compile } from '../../src/data/csv/compile';
import { parseCsvLine, csvField } from '../../src/utils/csvUtils';
import { parseRankings } from '../../src/utils/dataParser';
import { playerFields, entryFields, slotFields, rowFields, boardFields } from '../../src/data/fieldNames';

/** The example folder, with its ids and without them. It is also what the setup script uploads. */
const ROOT = 'data-example';
const walk = dir => readdirSync(dir).flatMap((name) => {
    const path = `${dir}/${name}`;
    return statSync(path).isDirectory() ? walk(path) : [path];
});
const example = () => Object.fromEntries(walk(ROOT).filter(p => p.endsWith('.csv'))
    .map(p => [p.slice(ROOT.length + 1), readFileSync(p, 'utf8')]));

/** Blanks the id column; the other cells stay as they are. */
const withoutIds = files => Object.fromEntries(Object.entries(files).map(([path, text]) => {
    let inQuotes = false, header = null;
    const out = [];
    let record = '';
    for (const line of text.split('\n')) {
        record = record ? `${record}\n${line}` : line;
        if ((line.match(/"/g) || []).length % 2) inQuotes = !inQuotes;
        if (inQuotes) continue;
        if (record.startsWith('#') || !record.trim()) out.push(record);
        else if (!header) { header = parseCsvLine(record); out.push(record); }
        else out.push(parseCsvLine(record).map((c, i) => csvField(header[i] === 'id' ? '' : c)).join(','));
        record = '';
    }
    return [path, out.join('\n')];
}));

/** The documents as content: ids of players, boards and seasons replaced by what they stand for. */
function content({ collections }) {
    const players = Object.fromEntries(Object.entries(collections.players).map(([id, d]) => [id, playerFields.fat(d)]));
    const who = id => players[id]?.name;
    const boards = {};
    Object.entries(collections.boards).forEach(([id, b]) => {
        boards[b.g] = Object.entries(collections[`boards/${id}/entries`] ?? {}).map(([pid, d]) => {
            const e = entryFields.fat(d);
            return `${who(pid)}|${e.position}|${e.round ?? '-'}.${e.tier ?? '-'}|${e.tag ?? ''}`;
        }).sort();
    });
    const facts = Object.fromEntries(Object.values(players).map(p => [p.name, p]));
    const charts = {};
    Object.keys(collections).filter(k => /scopes\/official\/(rows|bands)$/.test(k)).forEach((path) => {
        const [, , , stage, , , part] = path.split('/');
        Object.entries(collections[path]).forEach(([id, doc]) => {
            if (id === 'meta' || id === 'stamp') return;
            const row = part === 'rows' ? rowFields.fat(doc) : { label: id, slots: doc.s };
            const names = (row.slots ?? []).map(s => (s ? `${slotFields.fat(s).name}/${slotFields.fat(s).zone}` : '-'));
            while (names[names.length - 1] === '-') names.pop();
            if (names.length) charts[`${stage} ${row.label}`] = names;
        });
    });
    const said = Object.entries(collections).filter(([k]) => k.startsWith('evaluations/')).flatMap(([k, docs]) =>
        Object.values(docs).flatMap(doc => Object.values(doc).flatMap(kinds => Object.entries(kinds)
            .flatMap(([kind, lines]) => lines.map(l => `${who(k.split('/')[1])}|${kind}|${l.t}`))))).sort();
    const [draft] = Object.values(collections.draft_state);
    return { boards, facts, charts, said, draft: draft.value };
}

describe('the example folder', () => {
    let built, bare;
    beforeAll(() => {
        built = compile(example());
        bare = compile(withoutIds(example()));
    });

    it('holds the season: three boards, the official charts, the draft and the remarks', () => {
        const { boards, charts, said, draft, facts } = content(built);
        expect(Object.keys(boards).sort()).toEqual(['consensus', 'dan', 'ryan']);
        const placed = Object.fromEntries(Object.entries(boards)
            .map(([slug, rows]) => [slug, rows.filter(r => !r.includes('|-.')).length]));
        expect(placed).toEqual({ consensus: 313, dan: 245, ryan: 209 });
        expect(Object.keys(charts).some(k => k.startsWith('rosterState '))).toBe(true);
        expect(Object.keys(charts).some(k => k.startsWith('fa_state_v1 '))).toBe(true);
        expect(new Set(said.map(line => line.split('|')[0])).size).toBe(7);
        expect(draft.ourPicksLeft).toBeInstanceOf(Array);
        const season = Object.values(facts).filter(p => p.draftYear === 2026);
        expect(season.filter(p => p.draftPick != null)).toHaveLength(257);
        expect(season.filter(p => p.isUdfa === true).length).toBeGreaterThan(0);
    });

    it('keeps each board in its own file\'s order within a tier', () => {
        for (const slug of ['dan', 'ryan']) {
            const file = parseRankings(readFileSync(`data-example/2026/boards/${slug}.csv`, 'utf8'));
            const [boardId] = Object.entries(built.collections.boards).find(([, b]) => boardFields.fat(b).slug === slug);
            const tiers = {};
            Object.entries(built.collections[`boards/${boardId}/entries`]).forEach(([id, doc]) => {
                const e = entryFields.fat(doc);
                if (e.round != null) (tiers[`${e.round}.${e.tier}`] ??= []).push([e.withinGroup, id]);
            });
            const wanted = {};
            file.filter(r => r.round != null).forEach(r => (wanted[`${r.round}.${r.tier}`] ??= []).push(r.id));
            expect(Object.fromEntries(Object.entries(tiers)
                .map(([k, v]) => [k, v.sort((a, b) => a[0] - b[0]).map(x => x[1])])), slug).toEqual(wanted);
        }
    });

    it.each(['boards', 'charts', 'said', 'draft'])('%s are the same with no id in any file', (part) => {
        expect(content(bare)[part]).toEqual(content(built)[part]);
    });

    it('knows the same about every player with and without ids', () => {
        // Without ids a nickname is another player: the files spell one two ways.
        const withIds = content(built).facts, without = content(bare).facts;
        expect(Object.keys(without).sort()).toEqual([...Object.keys(withIds), 'Peter Nygra'].sort());
        const differs = Object.values(withIds).flatMap(p => ['school', 'draftYear', 'draftPick', 'team']
            .filter(k => (p[k] ?? null) !== (without[p.name][k] ?? null))
            .map(k => `${p.name} ${k}: ${p[k]} -> ${without[p.name][k]}`));
        expect(differs.filter(line => !/^(Pete|Peter) Nygra/.test(line))).toEqual([]);
    });

    it('takes an arrival as this year\'s signing only where no file says who signed', () => {
        const roster = '2026/roster.csv';
        const chart = 'name,position,school,spot,zone,arrival\nAl Ray,QB,X,QB,53,UDFA\nBo Day,QB,Y,QB,53,UDFA\n';
        const udfaOf = files => Object.values(compile(files).collections.players)
            .map(d => playerFields.fat(d)).filter(p => p.isUdfa).map(p => p.name).sort();
        expect(udfaOf({ [roster]: chart })).toEqual(['Al Ray', 'Bo Day']);
        expect(udfaOf({ [roster]: chart, '2026/picks.csv': 'name,position,school,overall,team\nAl Ray,QB,X,UDFA,KC\n' }))
            .toEqual(['Al Ray']);
        expect(udfaOf({ [roster]: chart, '2026/udfa_kc.csv': 'name,position,school,team\nBo Day,QB,Y,KC\n' }))
            .toEqual(['Bo Day']);
    });
});

describe('three seasons', () => {
    const seasons = years => Object.fromEntries(years.flatMap(year => Object.entries(withoutIds(example()))
        .map(([path, text]) => [path.replace('2026', year), text])));
    const timed = (files) => {
        const start = performance.now();
        const built = compile(files);
        return { built, took: performance.now() - start };
    };

    // About 1.4 s for three on this machine when alone. A full run slows everything
    // alike, so what is held is that three cost no more than a few times one.
    // Its own limit: eight compiles, on a machine that may be doing much else.
    it('are compiled in a time that grows with the files, not with their square', { timeout: 30_000 }, () => {
        const one = seasons(['2026']), three = seasons(['2024', '2025', '2026']);
        timed(one);
        // The best of a few runs, taken in turn: the load on the machine changes.
        let single = Infinity, took = Infinity, built;
        for (let turn = 0; turn < 4; turn += 1) {
            single = Math.min(single, timed(one).took);
            const run = timed(three);
            took = Math.min(took, run.took);
            built = run.built;
        }
        console.log(`one season ${Math.round(single)} ms, three ${Math.round(took)} ms`);
        expect(Object.keys(built.collections.seasons)).toHaveLength(3);
        expect(took).toBeLessThan(single * 6);
    });
});

describe('the club of a free-agency candidate', () => {
    const fa = 'name,position,school,spot\nAl Ray,QB,X,QB\nBo Day,QB,Y,QB\nCy Oak,QB,Z,QB\n';
    const clubs = files => Object.fromEntries(Object.values(compile(files).collections.players)
        .map(d => playerFields.fat(d)).map(p => [p.name, p.team ?? null]));

    it('is what the roster or the facts say, and ours only when nothing else names one', () => {
        expect(clubs({
            '2026/fa_candidates.csv': fa,
            '2026/roster.csv': 'name,position,school,spot,zone\nAl Ray,QB,X,QB,53\n',
            '2026/players.csv': 'name,position,school,team\nAl Ray,QB,X,NYJ\nBo Day,QB,Y,DAL\n',
        })).toEqual({ 'Al Ray': 'KC', 'Bo Day': 'DAL', 'Cy Oak': 'KC' });
    });

    it('does not come from a later season\'s list over what is known', () => {
        expect(clubs({
            '2026/players.csv': 'name,position,school,team\nBo Day,QB,Y,DAL\n',
            '2026/boards/dan.csv': 'name,position,school,round\nBo Day,QB,Y,1\n',
            '2027/fa_candidates.csv': 'name,position,school,spot\nBo Day,QB,Y,QB\n',
        })).toEqual({ 'Bo Day': 'DAL' });
    });
});

describe('files as people write them', () => {
    const picked = (files) => {
        const { collections, problems } = compile(files);
        return { players: Object.values(collections.players).map(d => playerFields.fat(d)), problems };
    };

    it('says when a board lists a player twice', () => {
        const { players, problems } = picked({
            '2026/boards/dan.csv': 'name,position,school,round,tier\nJakobe Thomas,S,Miami,3,4\nJakobe Thomas,S,Miami,5,3\n',
        });
        expect(players).toHaveLength(1);
        expect(problems).toEqual([expect.objectContaining({ line: 3, text: expect.stringContaining('twice') })]);
    });

    it('takes the later line of a player listed twice in the picks', () => {
        const { players, problems } = picked({
            '2026/picks.csv': 'name,position,school,overall,team\nAl Ray,QB,X,50,KC\nBo Day,CB,Y,1,LV\nAl Ray,QB,X,20,NYJ\n',
        });
        expect(players.find(p => p.name === 'Al Ray')).toMatchObject({ draftPick: 20, team: 'NYJ' });
        expect(problems).toEqual([expect.objectContaining({ line: 4, text: expect.stringContaining('The last line') })]);
    });

    it('keeps a quote inside a cell a character', () => {
        const { players, problems } = picked({
            '2026/boards/dan.csv': 'name,position,school,round,evaluation\nEd "Ace Lee,QB,X,1,\nBo Day,CB,Y,1,6\'2" and long\nCy Oak,WR,Z,1,\n',
        });
        expect(players.map(p => p.name).sort()).toEqual(['Bo Day', 'Cy Oak', 'Ed "Ace Lee']);
        expect(problems).toEqual([]);
    });

    it('names the line of a quote that is never closed, and keeps the rows after it', () => {
        const { players, problems } = picked({
            '2026/boards/dan.csv': 'name,position,school,round\n"Al Ray,QB,X,1\nBo Day,CB,Y,1\n',
        });
        expect(players.map(p => p.name)).toContain('Bo Day');
        expect(problems).toEqual([expect.objectContaining({ line: 2, text: expect.stringContaining('never closed') })]);
    });

    it('says when a cell that should not have lines runs over several', () => {
        const { problems } = picked({
            '2026/boards/dan.csv': 'name,position,school,round\n"Al Ray,QB,X,1\nBo Day,CB,Y,1\nCy",WR,Z,1\n',
        });
        expect(problems).toEqual([expect.objectContaining({ line: 2, text: expect.stringContaining('stray quote') })]);
    });
});
