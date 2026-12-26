import { pickNumberOf } from './draftPhase';
import { csvField, parseCsvLine } from './csvUtils';
import { normalisedCsv } from './csvFile';

const COLUMNS = ['id', 'name', 'position', 'school', 'overall', 'team'];
// Picks files written before the columns were renamed; the seed file is one.
const RENAMED = { player: 'name', playerid: 'id' };

/**
 * Serializes the current draft state into a robust CSV format with metadata headers.
 */
export const serializeDraftState = (draftedPlayers, ourPicksLeft) => {
    const timestamp = new Date().toISOString();
    let csv = `# DraftBoard Session Export\n`;
    csv += `# Exported: ${timestamp}\n`;
    csv += `# OurPicksLeft: ${ourPicksLeft.join(",")}\n`;
    csv += COLUMNS.join(",") + "\n";

    draftedPlayers.forEach(p => {
        const row = { ...p, id: p.playerId, overall: p.pickNumber };
        csv += COLUMNS.map(c => csvField(row[c] || "")).join(",") + "\n";
    });

    return csv;
};

/**
 * Deserializes a CSV string back into draft state objects.
 * Robust against missing columns or incomplete data.
 */
export const deserializeDraftState = (csvText) => {
    const lines = normalisedCsv(csvText).split("\n");
    let ourPicksLeft = [];
    const draftedPlayers = [];
    // Without a header somebody typed it, and nobody types ids.
    let columns = null;

    lines.forEach(line => {
        line = line.trim();
        if (!line) return;

        // Parse metadata headers
        if (line.startsWith("#")) {
            if (line.includes("OurPicksLeft:")) {
                const parts = line.split("OurPicksLeft:");
                if (parts[1]) {
                    ourPicksLeft = parts[1].split(",")
                        .map(n => parseInt(n.trim(), 10))
                        // A pick is 1 or more. An exhausted draft used to
                        // write "# OurPicksLeft: 0", which read back as a
                        // phantom pick 0 that could never come up and could
                        // never be cleared.
                        .filter(n => Number.isFinite(n) && n > 0);
                }
            }
            return;
        }

        const parts = parseCsvLine(line);
        const header = parts.map(h => h.trim().toLowerCase()).map(h => RENAMED[h] ?? h);
        if (!columns && header.includes("name") && header.includes("overall")) {
            columns = header;
            return;
        }
        const row = Object.fromEntries((columns ?? COLUMNS.slice(1)).map((c, i) => [c, parts[i] ?? ""]));

        let pickNumber = parseInt(row.overall, 10);
        if (isNaN(pickNumber)) pickNumber = row.overall;

        draftedPlayers.push({
            name: row.name || "Unknown Player",
            position: row.position || "",
            school: row.school || "",
            pickNumber,
            team: row.team || "-",
            playerId: row.id || null,
            drafted: true,
            draftedByUs: false // Will be reconciled by the hook
        });
    });

    // Sort by pick number, and remember that a pick number is not always a
    // number: this format records an undrafted signing with the literal UDFA,
    // which is the whole reason `pickNumber` is kept as a string when it will
    // not parse. `a.pickNumber - b.pickNumber` is NaN for those, and a
    // comparator that returns NaN does not throw — it quietly sorts nothing.
    // A session with any UDFA in it came back in FILE order: picks 3, 1, 2.
    //
    // Through draftPhase, which is where this rule lives: nothing outside it
    // compares a raw pickNumber against a number. Signings sort after every
    // pick and keep their order among themselves, the sort being stable.
    const order = (p) => pickNumberOf(p) ?? Number.MAX_SAFE_INTEGER;
    draftedPlayers.sort((a, b) => order(a) - order(b));

    return {
        draftedPlayers,
        ourPicksLeft
    };
};

/**
 * Generates a filename for the draft export.
 */
export const getExportFilename = () => {
    const now = new Date();
    const date = now.toISOString().split("T")[0];
    const time = now.getHours().toString().padStart(2, "0") + "-" +
        now.getMinutes().toString().padStart(2, "0");
    return `DraftBoard_Session_${date}_${time}.csv`;
};
