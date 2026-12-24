const rated = entry => entry.round != null || !!entry.tag;

/** Players some other board has placed or tagged, and this one has not (SPEC §2). */
export function ratedElsewhere(entriesByBoard, activeBoard, boardIds) {
    const of = id => (entriesByBoard[id]?.entries ?? []).filter(e => e.playerId && rated(e)).map(e => e.playerId);
    const here = new Set(of(activeBoard));
    return new Set(boardIds.filter(id => id !== activeBoard).flatMap(of).filter(id => !here.has(id)));
}
