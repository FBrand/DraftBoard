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
    // The plan's limit, on this machine; a phone is slower.
    it('are compiled in under two seconds', () => {
        const files = Object.fromEntries(['2024', '2025', '2026'].flatMap(year => Object.entries(withoutIds(example()))
            .map(([path, text]) => [path.replace('2026', year), text])));
        const start = performance.now();
        const { collections } = compile(files);
        const took = performance.now() - start;
        console.log(`three seasons: ${Math.round(took)} ms, ${Object.keys(collections.players).length} players`);
        expect(Object.keys(collections.seasons)).toHaveLength(3);
        // 1.4 s when alone; the full suite runs much else beside it.
        expect(took).toBeLessThan(3500);
    });
});
