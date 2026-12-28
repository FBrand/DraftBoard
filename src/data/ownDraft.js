/** A draft somebody works on alone. It stays in this browser (SPEC §6). */
import { device } from './device';

const AREA = 'draft';
const KEPT = ['playerId', 'name', 'position', 'school', 'pickNumber', 'team', 'draftedByUs', 'drafted'];

export function readOwnDraft(seasonId) {
    return device.get(AREA, seasonId, '') ?? null;
}

export function writeOwnDraft(seasonId, { on, draftedPlayers = [], ourPicksLeft = [], currentPick = 1 }) {
    const picks = draftedPlayers.map(p => Object.fromEntries(KEPT.map(f => [f, p[f] ?? (f === 'playerId' ? p.id : null)])));
    return device.put(AREA, seasonId, '', { on, draftedPlayers: picks, ourPicksLeft, currentPick });
}

export function removeOwnDraft(seasonId) {
    device.remove(AREA, seasonId, '');
}
