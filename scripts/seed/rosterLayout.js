/**
 * Reads the hand-edited seed rosters: one line per position row, each carrying
 * its spot count and its players, how each arrived written after his name. The
 * app does not read this layout.
 */
import { parseCsvLine } from '../../src/utils/csvUtils.js';
import { parseAcquisition } from '../../src/utils/draftPhase.js';
import { getSessionTeam, draftYear } from '../../src/utils/appSettings.js';
import { resolve as resolvePlayer, setFactsMany, beginBatch, endBatch } from '../../src/utils/playerRegistry.js';
import { makeSlot, slots53ForPos, SPECIALIST_IDS } from '../../src/utils/rosterState.js';

/**
 * Splits an imported cell into a slot, recording what the suffix says about
 * the player on his registry record along the way. The file keeps its format;
 * the app stores a plain name and a tag.
 */
// Filled while a file is being parsed and flushed once at the end — see
// setFactsMany. Module-scoped because the reader threads slotFromImport through
// several loops and passing a collector down all of them is noise.
let pendingFacts = null;

function slotFromImport(raw, zone, _position = '', dryRun = false) {
    const { name, facts } = parseAcquisition(raw, draftYear());
    if (!name) return null;
    const arrival = String(raw ?? '').trim().slice(name.length + 1).trim() || null;

    // Every player on a roster gets a record, not only the ones whose suffix
    // says something. Registering only the suffixed ones left most of the
    // roster — the veterans, who carry no suffix at all — with nothing to hang
    // a fact on, so their cards had no facts to show.
    // By NAME, with no position qualifier. The row label is an alignment —
    // "LDE", "LG", "NT", "WR.Z" — and the rankings files say "EDGE", "OG",
    // "DT". Handing the alignment to the resolver as if it were a position
    // makes it evidence that this is a DIFFERENT man, and it minted a second
    // record for twelve players: Peter Woods as DL.3T/Clemson and again as DT,
    // R Mason Thomas as EDGE/Oklahoma and again as LDE. Two records for one man
    // is the bug this registry exists to prevent — his facts land on one, his
    // board placement on the other.
    //
    // This is what nameMatcher already says to do: "Callers that know nothing
    // beyond the name (scraped roster data, ESPN sync) pass nothing and get the
    // original name-only behaviour — do not 'fix' those by forcing a qualifier
    // through." A roster is exactly that caller, and it was forcing one.
    // `create` is false for a DRY RUN — an import the expert has not agreed to
    // yet. Parsing used to be the write: resolving with creation minted a
    // record for every unknown name before anybody saw what the file would do.
    const id = resolvePlayer({ name }, { create: dryRun ? false : true });
    // Being on the roster IS the fact that he plays for this team.
    if (id && !dryRun) pendingFacts?.push({ id, patch: { team: getSessionTeam(), ...facts } });

    // The id is already in hand here, so the slot carries it from the moment
    // it is built rather than waiting to be stamped on the next save.
    return makeSlot(name, zone, arrival, id);
}

/**
 * @param {string} csvText
 * @param {{ dryRun?: boolean }} [options] dryRun parses and resolves WITHOUT
 *   creating a record or writing a fact, so an import can be shown to somebody
 *   before it is agreed to.
 */
export function parseRosterLayout(csvText, { dryRun = false } = {}) {
    pendingFacts = [];
    // Every player this import registers is written once, at the end, rather
    // than the whole collection per slot. See playerRegistry.beginBatch.
    if (!dryRun) beginBatch();
    const lines = csvText
        .trim()
        .split('\n')
        .map(l => l.trim())
        .filter(l => l && !l.toLowerCase().startsWith('phase'));

    const offense = [];
    const defense = [];
    const depthChart = {};
    const reserve = [];
    const cuts = [];
    const posCount = {};

    SPECIALIST_IDS.forEach(id => { depthChart[id] = []; });

    for (const line of lines) {
        const cols = parseCsvLine(line);
        const phase = cols[0].trim().toUpperCase();

        if (phase === 'IR') {
            const col2 = cols[2]?.trim() ?? '';
            const parsedSlots = parseInt(col2);
            const hasSlots53Col = !isNaN(parsedSlots);
            const rawSlots = hasSlots53Col ? cols.slice(3) : cols.slice(2);
            // Slots, not names — the arrival has to survive the file.
            const irSlots = rawSlots.map(s => s.trim()).filter(Boolean)
                .map(n => slotFromImport(n.replace(/^(PS:|IR:|R:)/i, '').trim(), 'ir', '', dryRun))
                .filter(Boolean);
            reserve.push(...irSlots);
            continue;
        }
        if (phase === 'CUT' || phase === 'CUTS') {
            const col2 = cols[2]?.trim() ?? '';
            const parsedSlots = parseInt(col2);
            const hasSlots53Col = !isNaN(parsedSlots);
            const rawSlots = hasSlots53Col ? cols.slice(3) : cols.slice(2);
            // Slots, not bare names: a cut player keeps how he arrived, so
            // moving him back onto the chart restores his tag and colour.
            const cutSlots = rawSlots.map(s => s.trim()).filter(Boolean)
                .map(n => slotFromImport(n.replace(/^(PS:|IR:|R:)/i, '').trim(), 'cut', '', dryRun))
                .filter(Boolean);
            cuts.push(...cutSlots);
            continue;
        }

        const pos = cols[1]?.trim() ?? '';
        const col2 = cols[2]?.trim() ?? '';
        const parsedSlots = parseInt(col2);
        // col2 is slots53 if it's a number (exported format), otherwise it's slot1 (legacy hand-edited format)
        const hasSlots53Col = !isNaN(parsedSlots);
        const rawSlots = hasSlots53Col ? cols.slice(3) : cols.slice(2);
        const explicitSlots53 = hasSlots53Col ? parsedSlots : null;

        if (phase === 'S' && SPECIALIST_IDS.includes(pos)) {
            const name = rawSlots.find(s => s.trim())?.trim();
            // Through slotFromImport like everyone else. Calling makeSlot
            // directly skipped registration, which made the kicker, punter and
            // long snapper the only players on the roster with no record — and
            // so the only ones whose card could never show a school.
            depthChart[pos] = name ? [slotFromImport(name, '53', pos, dryRun)].filter(Boolean) : [];
            continue;
        }

        const countKey = `${phase}-${pos}`;
        const idx = posCount[countKey] ?? 0;
        posCount[countKey] = idx + 1;
        const rowId = `${countKey}-${idx}`;

        const parsed = [];
        let rIndex = 0;
        const limit53 = explicitSlots53 ?? slots53ForPos(pos);

        rawSlots.forEach(s => {
            const v = s.trim();
            if (!v) return;

            let zone = '53';
            if (v.toUpperCase().startsWith('PS:')) zone = 'ps';
            else if (v.toUpperCase().startsWith('IR:')) zone = 'ir';
            else if (v.toUpperCase().startsWith('R:')) zone = 'r';
            else if (rIndex >= limit53) zone = 'r';

            const slot = slotFromImport(v.replace(/^(PS:|IR:|R:)/i, '').trim(), zone, pos, dryRun);
            if (!slot) return;

            if (zone === 'ps') {
                const psIdx = limit53 + (parsed.filter(x => x?.zone === 'ps').length);
                parsed[psIdx] = slot;
            } else if (zone === 'r') {
                const resIdx = limit53 + 3 + (parsed.filter(x => x?.zone === 'r').length);
                parsed[resIdx] = slot;
            } else if (zone === 'ir') {
                reserve.push(slot);
            } else {
                parsed[rIndex++] = slot;
            }
        });

        depthChart[rowId] = parsed;
        const chip = { id: rowId, label: pos, slots53: limit53 };
        if (phase === 'O') offense.push(chip);
        else if (phase === 'D') defense.push(chip);
    }

    // The records first, so setFactsMany has something to patch.
    if (!dryRun) {
        endBatch();
        // One write for every player on the roster, not one each.
        setFactsMany(pendingFacts);
    }
    pendingFacts = null;

    // The roster registers players the boards never saw — veterans, and the
    // Seed data used to be re-applied here so an imported veteran picked up a
    // school. It is the seeder's file now, and a player who arrives through an
    // import brings whatever the import carries — this app does not consult a
    // shipped text file to decide who somebody is.

    return { positionConfig: { offense, defense }, depthChart, reserve, cuts };
}
