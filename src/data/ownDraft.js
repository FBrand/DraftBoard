/** A draft somebody works on alone. It stays in this browser (SPEC §6). */
const key = seasonId => `own_draft_${seasonId}`;
const KEPT = ['playerId', 'name', 'position', 'school', 'pickNumber', 'team', 'draftedByUs', 'drafted'];

export function readOwnDraft(seasonId) {
    try {
        return JSON.parse(localStorage.getItem(key(seasonId)));
    } catch {
        return null;
    }
}

export function writeOwnDraft(seasonId, { on, draftedPlayers = [], ourPicksLeft = [], currentPick = 1, remotePicks = [] }) {
    const picks = draftedPlayers.map(p => Object.fromEntries(KEPT.map(f => [f, p[f] ?? (f === 'playerId' ? p.id : null)])));
    localStorage.setItem(key(seasonId), JSON.stringify({ on, draftedPlayers: picks, ourPicksLeft, currentPick, remotePicks }));
}

export function removeOwnDraft(seasonId) {
    localStorage.removeItem(key(seasonId));
}
