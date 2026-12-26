import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { compile } from '../../src/data/csv/compile';
import { parseCsvLine, csvField } from '../../src/utils/csvUtils';
import { playerFields, entryFields, slotFields, rowFields } from '../../src/data/fieldNames';
import snapshot from '../../public/seed-snapshot.json';

/** The example folder says what the seed says, with its ids and without them. */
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
    let seeded, built, bare;
    beforeAll(() => {
        seeded = content(snapshot);
        built = compile(example());
        bare = compile(withoutIds(example()));
    });

    it.each(['boards', 'charts', 'said', 'draft'])('%s are the seed\'s', (part) => {
        expect(content(built)[part]).toEqual(seeded[part]);
    });

    // The seed reads the facts file before the roster is in, so it knows less
    // about the veterans. Nothing it does know may differ here.
    // Both ways: nobody more and nobody fewer, or the Draft and UDFA screens differ.
    it('has the seed\'s picks and signings of the season, with and without ids', () => {
        const of = (made, is) => Object.values(content(made).facts)
            .filter(p => p.draftYear === 2026 && is(p)).map(p => p.name.replace('Peter Nygra', 'Pete Nygra')).sort();
        for (const is of [p => p.isUdfa === true, p => p.draftPick != null]) {
            const wanted = Object.values(seeded.facts).filter(p => p.draftYear === 2026 && is(p)).map(p => p.name).sort();
            expect(of(built, is)).toEqual(wanted);
            expect(of(bare, is)).toEqual(wanted);
        }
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

    it('knows what the seed knows about every player, with and without ids', () => {
        // Without ids a nickname is another player: the seed files spell one two ways.
        for (const [made, extra] of [[built, []], [bare, ['Peter Nygra']]]) {
            const { facts } = content(made);
            expect(Object.keys(facts).sort()).toEqual([...Object.keys(seeded.facts), ...extra].sort());
            const differs = Object.values(seeded.facts).flatMap(p => ['school', 'draftYear', 'draftPick', 'team']
                .filter(k => p[k] != null && p[k] !== '' && p[k] !== '-' && facts[p.name][k] !== p[k])
                .map(k => `${p.name} ${k}: ${p[k]} -> ${facts[p.name][k]}`));
            expect(differs).toEqual([]);
        }
    });

    it.each(['boards', 'charts', 'said', 'draft'])('%s are the seed\x27s with no id in any file', (part) => {
        expect(content(bare)[part]).toEqual(seeded[part]);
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

describe('files as people write them', () => {
    const picked = (files) => {
        const { collections, problems } = compile(files);
        return { players: Object.values(collections.players).map(d => playerFields.fat(d)), problems };
    };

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
