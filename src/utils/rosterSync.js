/**
 * Filling the roster from the stages that came before it.
 *
 * Free agency, the draft and UDFA each decide who arrives; the roster is where
 * they land. This walks all three and drops each player into the first free
 * 53-man slot of his position row.
 *
 * Two rules make it safe to run whenever you like, which is the point — it is
 * not a one-time bootstrap that goes stale:
 *
 *   - it only ever FILLS. Nothing occupied is overwritten, nothing is removed,
 *     so a placement made by hand after an earlier run survives the next one.
 *   - a player it cannot place is never guessed at: no inventing a position
 *     row, no overflowing into the practice squad. Somebody the chart has no
 *     row for goes to CUTS rather than being skipped — he arrived, so he
 *     belongs somewhere on the roster, and a man who silently went nowhere is
 *     a man you discover in September. Cuts is also where he can be dragged
 *     back from, and isAlreadyOnRoster reads cuts, so a second run leaves him
 *     there rather than trying again.
 *
 * It lived inside RosterView, where the only way to test it was to drive a
 * browser. It is a function of three values and a fourth out: it belongs here.
 */
import { makeSlot, rowsByPreference, specialistSpot } from './rosterState';
import { rowsFor } from './positionTaxonomy';
import { isDraftPick, isUndraftedSigning } from './draftPhase';

/** The name on a cut/reserve entry, which may be a slot or a bare name. */
const nameOf = (entry) => (typeof entry === 'string' ? entry : entry?.name ?? null);

/**
 * @returns {{next: object, placed: number, noRow: number, rowFull: number,
 *            alreadyPresent: number, changed: boolean}}
 *   `next` is the new roster state; the counts are what to tell the user.
 *   `changed` is false when nothing moved, and then `next` is the state given.
 */
export function syncFromStages({ state, fa = null, draftedPlayers = [] }) {
    const ourPicks = (draftedPlayers || []).filter(p => p.draftedByUs && isDraftPick(p));
    const udfaSignings = (draftedPlayers || []).filter(p => p.draftedByUs && isUndraftedSigning(p));

    let placed = 0, noRow = 0, rowFull = 0, alreadyPresent = 0, spotTaken = 0;
    const elsewhere = [];

    // cuts is copied, because unplaced arrivals are appended to it below.
    const next = { ...state, depthChart: { ...state.depthChart }, cuts: [...(state.cuts ?? [])] };
    const dc = next.depthChart;
    const allChips = [...state.positionConfig.offense, ...state.positionConfig.defense];

    // Cuts and reserve hold SLOTS now, not bare names — they carry how the
    // player arrived, so a man moved out and back is still a free agent rather
    // than becoming a plain veteran. A membership test written against the old
    // shape silently stopped matching, and sync would haul a player you had
    // just cut straight back onto the 53.
    // By id where both have one: two men can share a name.
    const isAlreadyOnRoster = (name, id) => {
        const same = entry => !!entry && (id && entry.playerId ? entry.playerId === id : nameOf(entry) === name);
        return Object.values(dc).some(slots => (slots ?? []).some(same))
            || (next.reserve ?? []).some(same)
            || (next.cuts ?? []).some(same);
    };

    // The id travels with the man. An FA slot carries one now, and a pick
    // carries one, so the roster slot this creates is exact rather than a name
    // somebody will have to match again later.
    const placeInFirstEmpty53 = (name, declaredPos, playerId = null) => {
        if (!name || !declaredPos) return;
        if (isAlreadyOnRoster(name, playerId)) { alreadyPresent++; return; }

        const groups = rowsByPreference(declaredPos, state.positionConfig);
        if (!groups.length) {
            const special = specialistSpot(declaredPos);
            if (special && special in dc && !dc[special]?.[0]) {
                dc[special] = [makeSlot(name, '53', null, playerId)];
                placed += 1;
                return;
            }
            // To cuts, not skipped. Still no guessing at a row: cuts is not a
            // position, it is the roster saying he arrived and has no place
            // yet, which is exactly true and is visible.
            next.cuts.push(makeSlot(name, 'cut', null, playerId));
            if (special && special in dc) spotTaken += 1; else noRow += 1;
            return;
        }

        // A free 53-man slot: in a row of his own, and only then in a compatible
        // one. Full all round, he is left out; nobody is overwritten.
        const own = rowsFor(declaredPos, { own: true });
        const borrowed = label => label !== declaredPos && !own.includes(label) && rowsFor(declaredPos).includes(label);
        for (const rows of groups) {
            const open = rows.map((id) => {
                const limit = allChips.find(p => p.id === id)?.slots53 ?? 2;
                const on53 = (dc[id] ?? []).slice(0, limit).filter(Boolean).length;
                return { id, limit, on53 };
            }).filter(r => r.on53 < r.limit).sort((a, b) => a.on53 - b.on53);
            if (!open.length) continue;
            const { id, limit } = open[0];
            const arr = dc[id] = [...(dc[id] ?? [])];
            for (let i = 0; i < limit; i += 1) {
                if (arr[i]) continue;
                arr[i] = makeSlot(name, '53', null, playerId);
                placed += 1;
                const { label } = allChips.find(p => p.id === id);
                if (borrowed(label)) elsewhere.push(`${name} at ${label}`);
                return;
            }
        }
        rowFull += 1;
    };

    if (fa?.depthChart) {
        const faChips = [...(fa.positionConfig?.offense ?? []), ...(fa.positionConfig?.defense ?? [])];
        Object.entries(fa.depthChart).forEach(([faRowId, slots]) => {
            const label = faChips.find(p => p.id === faRowId)?.label ?? faRowId;
            (slots || []).forEach(s => { if (s) placeInFirstEmpty53(s.name, label, s.playerId ?? null); });
        });
    }
    ourPicks.forEach(p => placeInFirstEmpty53(p.name, p.position, p.playerId ?? p.id ?? null));
    udfaSignings.forEach(p => placeInFirstEmpty53(p.name, p.position, p.playerId ?? p.id ?? null));

    // Moving somebody to cuts is a change just as placing him is: the new
    // state has to be returned or the arrival is lost, which is what the old
    // behaviour did to him.
    const moved = placed > 0 || noRow > 0 || spotTaken > 0;
    return {
        next: moved ? next : state,
        changed: moved,
        placed, noRow, rowFull, alreadyPresent, spotTaken, elsewhere,
    };
}

/** What to show after a run. Separate from the work so the wording is testable. */
export function describeSync({ placed, noRow, rowFull, alreadyPresent, spotTaken = 0, elsewhere = [] }) {
    // Said by name: a tackle standing at guard should not go unnoticed.
    const moved = elsewhere.length ? ` In a row that is not their own: ${elsewhere.join(', ')}.` : '';
    const skips = [
        // Says where they went. The old wording was wrong even before they
        // went to cuts: BUGS.md #22 — it named the POSITION when the thing
        // missing was a row for it.
        noRow && `${noRow} had no position row and went to cuts`,
        spotTaken && `${spotTaken} found the spot taken and went to cuts`,
        rowFull && `${rowFull} had no free 53-man slot`,
        alreadyPresent && `${alreadyPresent} already on the roster`,
    ].filter(Boolean);

    if (placed > 0) {
        return {
            message: `Placed ${placed} player${placed === 1 ? '' : 's'}`
                + (skips.length ? ` — skipped: ${skips.join(', ')}.` : '.') + moved,
            tone: 'success',
        };
    }
    return {
        message: skips.length
            ? `Nothing placed — ${skips.join(', ')}.`
            : 'Nothing to sync — no FA candidates, draft picks, or UDFA signings found.',
        tone: 'info',
    };
}
