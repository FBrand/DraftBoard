import { readStored } from '../utils/readStored';

/** A draft somebody works on alone. It stays in this browser (SPEC §6). */
const key = seasonId => `own_draft_${seasonId}`;
const KEPT = ['playerId', 'name', 'position', 'school', 'pickNumber', 'team', 'draftedByUs', 'drafted'];

export function readOwnDraft(seasonId) {
    return readStored(key(seasonId));
}

export function writeOwnDraft(seasonId, { on, draftedPlayers = [], ourPicksLeft = [], currentPick = 1, remotePicks = [] }) {
    const picks = draftedPlayers.map(p => Object.fromEntries(KEPT.map(f => [f, p[f] ?? (f === 'playerId' ? p.id : null)])));
    try {
        localStorage.setItem(key(seasonId), JSON.stringify({ on, draftedPlayers: picks, ourPicksLeft, currentPick, remotePicks }));
        return true;
    } catch {
        return false;
    }
}

export function removeOwnDraft(seasonId) {
    localStorage.removeItem(key(seasonId));
}
