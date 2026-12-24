import { canonicalPosition, compatiblePositions } from './positionTaxonomy';

const NICKNAME_MAP = {
    "kc": "kevin",
    "tj": "t",
    "dj": "d",
    "cj": "c",
    "aj": "a",
    "jj": "j",
    "rj": "r",
    "vj": "v",
    // Can add more here
};

// 1. Punctuation & space normalization
export function normalizeString(name) {
    if (!name) return "";
    return name.toLowerCase()
        .replace(/[.,'´`-]/g, "")
        .replace(/\s+/g, " ")
        .trim();
}

// 2. Suffix stripping
function stripSuffix(name) {
    // Remove jr, sr, ii, iii, iv if they are at the end of the string
    return name.replace(/\s+(jr|sr|ii|iii|iv)$/g, "").trim();
}

// 3. Nickname mapping on the first name
function applyNickname(name) {
    const parts = name.split(" ");
    if (parts.length > 0 && NICKNAME_MAP[parts[0]]) {
        parts[0] = NICKNAME_MAP[parts[0]];
    }
    return parts.join(" ");
}

// 4. Levenshtein Distance
/**
 * @param {string} a
 * @param {string} b
 * @param {number} [maxDist] stop once the answer is certainly greater than this
 *
 * The cap is what makes this affordable. Nothing past distance 2 is ever
 * accepted by the only caller, and the full matrix is O(len*len) — so once
 * every cell in a row exceeds the cap, no later row can come back under it and
 * the rest of the matrix is wasted work. Boot spent 1.96 SECONDS in here:
 * resolving the player pool is mostly misses, and a miss is what runs the
 * distance pass against every name already known.
 */
export function getLevenshteinDistance(a, b, maxDist = Infinity) {
    if (a.length === 0) return b.length;
    if (b.length === 0) return a.length;
    if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1;

    const matrix = [];

    // Increment along the first column of each row
    for (let i = 0; i <= b.length; i++) {
        matrix[i] = [i];
    }

    // Increment each column in the first row
    for (let j = 0; j <= a.length; j++) {
        matrix[0][j] = j;
    }

    // Fill in the rest of the matrix
    for (let i = 1; i <= b.length; i++) {
        let rowBest = Infinity;
        for (let j = 1; j <= a.length; j++) {
            if (b.charAt(i - 1) === a.charAt(j - 1)) {
                matrix[i][j] = matrix[i - 1][j - 1];
            } else {
                matrix[i][j] = Math.min(
                    matrix[i - 1][j - 1] + 1, // substitution
                    Math.min(
                        matrix[i][j - 1] + 1, // insertion
                        matrix[i - 1][j] + 1  // deletion
                    )
                );
            }
            if (matrix[i][j] < rowBest) rowBest = matrix[i][j];
        }
        // Every cell in this row is already past the cap, and a later row can
        // only be larger — the answer cannot come back under it.
        if (rowBest > maxDist) return maxDist + 1;
    }

    return matrix[b.length][a.length];
}

/**
 * Pre-computes name normalizations for a player list. Callers that look up
 * many names against the same list in a loop (see useDraftState.js) should
 * build this once and reuse it via findMatchingIndex, rather than calling
 * findMatchingPlayerIndex per lookup — that rebuilds this list from scratch
 * every time, which turns an O(N) loop into an accidental O(N*M) one.
 */
export function buildNameIndex(playersList) {
    if (!playersList) return [];
    return playersList.map((p, idx) => {
        const norm = normalizeString(p.name);
        const noSuffix = stripSuffix(norm);
        const nick = applyNickname(noSuffix);
        return {
            index: idx, name: p.name, position: p.position, school: p.school,
            norm, noSuffix, nick,
            // Folded once, here, rather than once per comparison. discriminates()
            // recomputed both for every candidate on every lookup — 1.64 seconds
            // of boot went into basePos alone, a string split and an uppercase
            // done half a million times.
            basePosition: basePos(p.position),
            normSchool: normSchool(p.school),
        };
    });
}

// "WR.3" -> "WR". Positions carry a depth suffix in some of the app's data.
//
// "URA" folds to nothing. It is not a position — useDraftState writes it as the
// "Unranked Placeholder" for somebody the live sync saw and the board has never
// heard of, and the shipped picks file carries rows exported from such a
// session. Treating it as a position made it EVIDENCE OF A DIFFERENCE, which is
// the opposite of what it says: it declares that the position is unknown. Only
// fields both sides declare can discriminate, and this one declares nothing.
// Enrique Cruz Jr was in the registry twice for exactly that reason — OT from
// the rankings file and URA from his pick.
const UNKNOWN_POSITION = 'URA';
export function basePos(position) {
    // Through the taxonomy first, so an ALIGNMENT folds to the position it
    // belongs to: LDE and RDE are both EDGE, LG and OG are both IOL, NT is
    // DL. Without it the two vocabularies looked like two men, and seven of
    // the twelve registry duplicates were exactly that — a rankings file
    // saying what he plays against a roster or picks file saying where he
    // stands.
    //
    // CONTAINMENT only. `canonicalPosition` never consults the compatibility
    // table, and must not: OT and IOL can fill each other's rows, but merging
    // them here would make one record out of two men who share a name, one a
    // tackle and one a guard.
    //
    // URA still folds to nothing — canonicalPosition returns '' for it,
    // because it declares that the position is unknown rather than naming one.
    const canonical = canonicalPosition(position);
    if (!canonical || canonical === UNKNOWN_POSITION) return '';
    return canonical.split('.', 1)[0];
}

function normSchool(school) {
    return normalizeString(school).replace(/\b(university|college|state|of|the)\b/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * A cheap, exact key for the same identity: normalised name (punctuation,
 * case, suffix and nickname folded) plus base position.
 *
 * This is for grouping large lists — joining three rankings files into one
 * pool, say — where the fuzzy cascade below would mean a Levenshtein pass per
 * player against every player seen so far. It catches the differences that
 * actually occur between files built by the same pipeline (punctuation, "Jr",
 * casing) and deliberately not the ones that need judgement.
 */
export function nameKey(name) {
    return applyNickname(stripSuffix(normalizeString(name)));
}

export function identityKey(name, position) {
    return `${nameKey(name)}|${basePos(position)}`;
}

/**
 * A player's identity is his name, position and school together — any one of
 * the three differing makes him a different player. Two people really do turn
 * up in one draft class with the same name, and a board that silently merged
 * them would put one man's tape under the other man's tier.
 *
 * Only fields BOTH sides declare can tell two players apart. Rankings files
 * carry no school column and some sources spell positions their own way, so a
 * field that is missing on either side is not evidence of a difference — it
 * simply can't discriminate, and the name still decides.
 */
/**
 * @param {object} entry     a buildNameIndex entry, or a bare player
 * @param {object} qualifier already folded to {basePosition, normSchool}
 *
 * Takes the qualifier pre-folded and prefers the entry own pre-folded keys,
 * falling back for callers that pass a raw player rather than an index entry.
 */
function discriminates(entry, qualifier) {
    if (qualifier.basePosition && entry.position
        && (entry.basePosition ?? basePos(entry.position)) !== qualifier.basePosition) return true;
    if (qualifier.normSchool && entry.school
        && (entry.normSchool ?? normSchool(entry.school)) !== qualifier.normSchool) return true;
    return false;
}

/**
 * Finds the index of a player in a pre-built name index (see buildNameIndex),
 * using a cascade of matching strategies.
 *
 * `qualifier` is optional — a player-ish `{ position, school }`, or a bare
 * position string. When given, the name is a *qualified* key rather than the
 * whole identity: the search only ever matches players it can't tell apart
 * from this one, and reports "not found" rather than merging two people.
 * Callers that know nothing beyond the name pass nothing and get the original
 * name-only behaviour.
 */
/**
 * A match the position qualifier REFUSED, where the two positions are merely
 * compatible rather than contradictory — one man two sources describe
 * differently, or two men who happen to share a name. This cannot tell those
 * apart, which is exactly why it does not decide anything.
 *
 * Separate from findMatchingIndex on purpose, and opt-in on purpose. Folding
 * compatibility into the ordinary path would make every boot quietly merge
 * records nobody approved — and boot is where there is no one to ask. The one
 * caller is prospects.classify(), which hands the result to a person: the Add
 * Players verification step already blocks submit on a collision and offers
 * the existing player's card, so a proposal has somewhere to go.
 *
 * Returns -1 unless the name matches AND the only thing standing in the way
 * was a compatible position. A school that genuinely disagrees still refuses:
 * the point is to question the weakest evidence, not to abandon evidence.
 */
export function findCompatibleIndex(targetName, mappedList, qualifier = null) {
    if (!targetName || !mappedList?.length || !qualifier) return -1;
    const q = typeof qualifier === 'string' ? { position: qualifier } : qualifier;
    if (!q.position) return -1;

    // Already an ordinary match — nothing to propose.
    if (findMatchingIndex(targetName, mappedList, q) !== -1) return -1;

    const qBase = basePos(q.position);
    const qSchool = normSchool(q.school);
    const plausible = mappedList.filter((p) => {
        if (qSchool && p.school && (p.normSchool ?? normSchool(p.school)) !== qSchool) return false;
        const pBase = p.basePosition ?? basePos(p.position);
        return pBase && qBase && pBase !== qBase && compatiblePositions(pBase, qBase);
    });
    if (!plausible.length) return -1;

    // Name-only among the plausible ones: position has already done all the
    // work it is entitled to do here.
    return findMatchingIndex(targetName, plausible);
}

export function findMatchingIndex(targetName, mappedList, qualifier = null) {
    if (!targetName || !mappedList || mappedList.length === 0) return -1;

    if (qualifier) {
        const q = typeof qualifier === 'string' ? { position: qualifier } : qualifier;
        if (q.position || q.school) {
            // Folded once for the whole scan rather than per candidate.
            const folded = { basePosition: basePos(q.position), normSchool: normSchool(q.school) };
            const scoped = mappedList.filter(p => !discriminates(p, folded));
            if (scoped.length !== mappedList.length) {
                return scoped.length ? findMatchingIndex(targetName, scoped) : -1;
            }
        }
    }

    // Normalizations for the target
    const targetNorm = normalizeString(targetName);
    const targetNoSuffix = stripSuffix(targetNorm);
    const targetNick = applyNickname(targetNoSuffix);

    // Strategy 1: Exact Match (Normalized Punctuation & Case)
    let match = mappedList.find(p => p.norm === targetNorm);
    if (match) return match.index;

    // Strategy 2: Suffix Stripped Exact Match
    match = mappedList.find(p => p.noSuffix === targetNoSuffix);
    if (match) return match.index;

    // Strategy 3: Nickname Applied Exact Match
    match = mappedList.find(p => p.nick === targetNick);
    if (match) return match.index;

    // Strategy 4: Fallback Contains (using the heavily normalized names)
    match = mappedList.find(p => p.nick.includes(targetNick) || targetNick.includes(p.nick));
    if (match) return match.index;

    // Strategy 5: Similarity Match (Levenshtein)
    // Only accept if distance is <= 2 AND distance ratio is small
    let bestIndex = -1;
    let bestDist = Infinity;

    for (let i = 0; i < mappedList.length; i++) {
        const p = mappedList[i];
        // Levenshtein distance is always >= the length difference between the
        // two strings, and nothing past distance 2 is ever accepted below —
        // so a bigger length gap can be rejected without the O(len*len) scan.
        if (Math.abs(targetNick.length - p.nick.length) > 2) continue;
        // Nothing past 2 is accepted below, so nothing past 2 is worth computing.
        const dist = getLevenshteinDistance(targetNick, p.nick, 2);
        if (dist < bestDist) {
            bestDist = dist;
            bestIndex = p.index;
        }
    }

    // Distance 1 or 2 threshold. If it's a short 6 character name, distance 2 is too much (33% diff).
    // Let's cap distance at 2, and require it to be < 20% of the name length or absolute distance of 1.
    if (bestIndex !== -1) {
        if (bestDist === 1 && targetNick.length >= 5) {
            return bestIndex;
        }
        if (bestDist <= 2 && targetNick.length >= 10) {
            return bestIndex;
        }
    }

    return -1;
}

/**
 * Convenience wrapper for one-off lookups against a list. Builds the name
 * index on every call, so it's fine for a single lookup but should NOT be
 * used inside a loop over many names — use buildNameIndex + findMatchingIndex
 * instead in that case.
 */
export function findMatchingPlayerIndex(targetName, playersList) {
    return findMatchingIndex(targetName, buildNameIndex(playersList));
}

/**
 * Finds `player` in `list` the way ordinary operation should: by id first,
 * since the caller almost always already has one (the player came from a
 * card the UI already resolved to render it) — never by fuzzy name matching
 * a player you can already point at directly. Falls back to a qualified
 * name match (never bare) only when there's genuinely no id to use, or the
 * id doesn't resolve against this particular list (a stale id, or a list
 * that doesn't happen to carry this player).
 *
 * `listIdField` names the id field on LIST items — `player` itself is
 * always read via `.id`, but what it's being matched against isn't always
 * shaped the same way: a player registry list uses `id`, a board's scouting
 * entries use `playerId`.
 *
 * Fuzzy matching belongs at ingestion, where a name is all external data
 * ever had — not here, where re-deriving identity from a name the caller
 * could have used an id for instead is how two same-named players collide.
 */
export function resolvePlayerIndex(player, list, listIdField = 'id') {
    if (player?.id) {
        const byId = list.findIndex(p => p[listIdField] === player.id);
        if (byId !== -1) return byId;
    }
    if (!player?.name) return -1;
    return findMatchingIndex(player.name, buildNameIndex(list), player);
}

/**
 * Where a player somebody has just chosen sits in a list. Unlike
 * resolvePlayerIndex, an entry carrying another id is another man, whatever he
 * is called: the one chosen may be a new namesake.
 */
export function indexOfPlayer(player, list) {
    const open = list.map((p, index) => ({ p, index }))
        .filter(({ p }) => !player?.id || !p.id || p.id === player.id);
    const at = resolvePlayerIndex(player, open.map(o => o.p));
    return at === -1 ? -1 : open[at].index;
}
