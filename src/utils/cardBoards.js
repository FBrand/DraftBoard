/** Which boards a player's card pages through. */

/**
 * The season being looked at, every board of it; from other seasons only those
 * that gave him a round, since a new class is not on last year's boards.
 */
export function cardBoards(boards, states, playerId, seasonId) {
    return boards.filter(board => board.seasonId === seasonId
        || states[board.id]?.entries?.some(e => e.playerId === playerId && e.round != null));
}
