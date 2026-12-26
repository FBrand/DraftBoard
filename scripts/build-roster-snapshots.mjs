/**
 * Derives last season's roster from `data-example/2026/roster.csv`, the roster as it
 * stands the day before cutdown: everybody on it who was not acquired since
 * that season ended. A player's arrival says which:
 *
 *   FA     signed in this free agency      -> not a holdover
 *   UDFA   signed after this draft         -> not a holdover
 *   N      drafted in this draft (a bare round number) -> not a holdover
 *   YY/R, IR, TR or nothing                -> a holdover
 *
 * It does not derive roster_predraft.csv: that is the club's own pre-draft depth
 * chart, with everybody let go in March still on it.
 *
 *   node scripts/build-roster-snapshots.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseCsvLine } from '../src/utils/csvUtils.js';

const file = path => new URL(`../${path}`, import.meta.url);
const [head, ...lines] = readFileSync(file('data-example/2026/roster.csv'), 'utf8').split('\n').filter(l => l.trim());
const at = parseCsvLine(head).indexOf('arrival');

const holdovers = lines.filter((line) => {
    const arrival = String(parseCsvLine(line)[at] ?? '').trim().toUpperCase();
    return arrival !== 'FA' && arrival !== 'UDFA' && !/^\d{1,2}$/.test(arrival);
});
writeFileSync(file('seed-data/roster_2025_end.csv'), `${[head, ...holdovers].join('\n')}\n`);
console.log(`roster_2025_end.csv: ${holdovers.length} of ${lines.length} players`);
