/**
 * What can happen to a draft, as functions over the one list that holds it:
 *
 *     { drafted, ourPicksLeft, currentPick }
 *
 * `drafted` is every pick and signing. What the board shows as taken and what
 * "your picks" lists are read off it (draftReconcile), not kept beside it.
 *
 * Nothing here reads or writes the store. Whether a move is allowed (the season,
 * the player's draft year) is the caller's question.
 */
import {
    pickNumberOf, isDraftPick, isUndraftedSigning, latestDraftPick, highestDraftPick, lastDraftPick,
} from './draftPhase';

export const NEW_DRAFT = { drafted: [], ourPicksLeft: [], currentPick: 1 };

/** Whether a pick is already recorded for him. */
export const isTaken = (drafted, id) => !!id && drafted.some(d => (d.playerId ?? d.id) === id);

const inOrder = numbers => [...new Set(numbers)].sort((a, b) => a - b);

/** The player goes with the pick now on the clock. `team` is whose offseason this is. */
export function makePick(state, player, playerId, team) {
    const pickNumber = state.currentPick;
    const ours = state.ourPicksLeft.includes(pickNumber);
    const pick = {
        ...player, playerId, drafted: true, pickNumber, draftedByUs: ours, team: ours ? team : '-',
    };
    return {
        state: {
            ...state,
            drafted: [...state.drafted, pick],
            ourPicksLeft: ours ? state.ourPicksLeft.filter(n => n !== pickNumber) : state.ourPicksLeft,
            currentPick: pickNumber + 1,
        },
        pick,
    };
}

/** One number held twice: the player kept has it, the others leave the draft. */
export function keepPick(state, pickNumber, playerId) {
    const held = state.drafted.filter(p => pickNumberOf(p) === pickNumber);
    if (held.length < 2 || !held.some(p => p.playerId === playerId)) return state;
    // One line stays, also where both lines are the same player.
    const kept = held.find(p => p.playerId === playerId);
    return { ...state, drafted: state.drafted.filter(p => pickNumberOf(p) !== pickNumber || p === kept) };
}

export const pickAt = (drafted, pickNumber) => drafted.find(p => isDraftPick(p) && pickNumberOf(p) === pickNumber);

/** The same pick, a different player. The number, club and whose pick it was stay. */
export function swapPick(state, pickNumber, player, playerId) {
    const old = pickAt(state.drafted, pickNumber);
    if (!old) return state;
    const next = { ...player, playerId, drafted: true, pickNumber, draftedByUs: old.draftedByUs, team: old.team };
    return {
        ...state,
        drafted: state.drafted.map(p => (isDraftPick(p) && pickNumberOf(p) === pickNumber ? next : p)),
    };
}

/**
 * Signs undrafted players, numbered on from the end of the draft. The number is
 * an identifier and not a pick, and `currentPick` never moves.
 *
 * @param {Array<object>} players  each with `playerId`; `team` absent means ours,
 *   empty means signed with no club yet
 */
export function sign(state, players, team) {
    // Rows read from a file carry a label instead of a number and count for nothing.
    let pickNumber = state.drafted.reduce((max, p) => {
        if (!isUndraftedSigning(p)) return max;
        const n = Number(p.pickNumber);
        return Number.isFinite(n) ? Math.max(max, n) : max;
    }, lastDraftPick());
    const signed = players.map((player) => {
        pickNumber += 1;
        const club = player.team === undefined ? team : (player.team || null);
        return { ...player, drafted: true, pickNumber, draftedByUs: club === team, team: club };
    });
    return { state: { ...state, drafted: [...state.drafted, ...signed] }, signed };
}

/** Takes back the latest pick; ours goes back among our picks left. */
export function undoLatest(state) {
    const last = latestDraftPick(state.drafted);
    if (!last) return state;
    const pickNumber = pickNumberOf(last);
    return {
        ...state,
        drafted: state.drafted.filter(p => p !== last),
        ourPicksLeft: last.draftedByUs ? inOrder([...state.ourPicksLeft, pickNumber]) : state.ourPicksLeft,
        currentPick: pickNumber,
    };
}

/** Takes back every pick; undrafted signings stay. */
export function resetPicks(state) {
    const ours = state.drafted.filter(p => p.draftedByUs && isDraftPick(p)).map(pickNumberOf);
    return {
        ...state,
        drafted: state.drafted.filter(p => !isDraftPick(p)),
        ourPicksLeft: inOrder([...state.ourPicksLeft, ...ours]),
        currentPick: 1,
    };
}

/** Takes back every undrafted signing; the picks and the clock stay. */
export const resetSignings = state => ({ ...state, drafted: state.drafted.filter(p => !isUndraftedSigning(p)) });

/**
 * Replaces the picks with those of a file.
 *
 * @param {object} imported  {draftedPlayers, ourPicksLeft} — every row with the
 *   id its review settled, and nobody who cannot be picked
 * @param {Array} pool  the board, for what a file does not say about a player
 */
export function importPicks(state, imported, pool, team) {
    const drafted = imported.draftedPlayers.map((row) => {
        // `draftedByUs` as the file says: "our picks left" is what remains, not
        // what was made.
        const draftedByUs = row.draftedByUs === true || row.team === team;
        const known = pool.find(p => p.id === row.playerId);
        if (!known) return { ...row, draftedByUs };
        return {
            ...known, playerId: row.playerId, pickNumber: row.pickNumber, team: row.team, drafted: true, draftedByUs,
        };
    });
    return {
        ...state,
        drafted,
        ourPicksLeft: Array.isArray(imported.ourPicksLeft) ? imported.ourPicksLeft : state.ourPicksLeft,
        currentPick: highestDraftPick(drafted) + 1,
    };
}
