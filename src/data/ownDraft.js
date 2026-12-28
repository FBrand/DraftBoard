/**
 * A draft somebody works on alone (SPEC §6). An expert's is kept in the
 * database, where only they read it; a visitor's stays in this browser.
 */
import { device } from './device';
import { repository } from './repository';
import { landed } from './landed';

const AREA = 'draft';
// Which person has had a season's browser copy considered for the database.
const TAKEN = 'draftTaken';
const KEPT = ['playerId', 'name', 'position', 'school', 'pickNumber', 'team', 'draftedByUs', 'drafted'];

/** Where this expert's drafts are, or null for somebody whose draft stays here. */
const stored = () => (repository.isExpert() ? `authors/${repository.identity()}/drafts` : null);
const local = seasonId => device.get(AREA, seasonId, '') ?? null;

/** Whether it may be written: nothing goes over a draft that has not been read. */
export function ownDraftRead() {
    const path = stored();
    return !path || repository.hasRead(path);
}

/** Reads an expert's drafts and, once, takes up one that only this browser holds. */
export async function openOwnDraft(seasonId) {
    const path = stored();
    if (!path) return;
    await repository.ready(path);
    const held = local(seasonId);
    const me = repository.identity();
    if (!repository.hasRead(path) || !held || device.get(TAKEN, seasonId, me)) return;
    device.put(TAKEN, seasonId, me, true);
    if (!repository.get(path, seasonId)) repository.set(path, seasonId, held);
}

export function readOwnDraft(seasonId) {
    const path = stored();
    return path ? repository.get(path, seasonId) : local(seasonId);
}

export function writeOwnDraft(seasonId, { on, draftedPlayers = [], ourPicksLeft = [], currentPick = 1 }) {
    const picks = draftedPlayers.map(p => Object.fromEntries(
        KEPT.map(f => [f, p[f] ?? (f === 'playerId' ? p.id : null)])));
    const draft = { on: !!on, draftedPlayers: picks, ourPicksLeft, currentPick };
    const path = stored();
    if (!path) return device.put(AREA, seasonId, '', draft);
    return ownDraftRead() ? repository.set(path, seasonId, draft) : Promise.resolve();
}

export function removeOwnDraft(seasonId) {
    device.remove(AREA, seasonId, '');
    const path = stored();
    return path ? repository.remove(path, seasonId) : Promise.resolve();
}

/** Every draft of this person's, by season: an expert's from the database. */
export async function ownDrafts({ read = true } = {}) {
    const here = Object.fromEntries(device.records(AREA).map(({ key: [, season], doc }) => [season, doc]));
    const path = stored();
    if (!path) return here;
    if (read) await repository.ready(path, { quiet: true }).catch(() => {});
    // The browser's stands for a season only while it has not been considered.
    const me = repository.identity();
    const left = Object.entries(here).filter(([season]) => !device.get(TAKEN, season, me));
    return { ...Object.fromEntries(left), ...repository.docs(path) };
}

/** Puts a draft from a file where this person's drafts are, or throws. */
export async function restoreOwnDraft(seasonId, draft) {
    await openOwnDraft(seasonId);
    const path = stored();
    if (!path) {
        await writeOwnDraft(seasonId, draft);
        if (device.problem()) throw new Error('could not be stored (is the browser full?)');
        return;
    }
    if (!ownDraftRead()) throw new Error('could not be read from the database');
    await landed([path], () => writeOwnDraft(seasonId, draft));
}

/** Calls `fn` when the expert's draft changes elsewhere. Returns how to stop. */
export function followOwnDraft(fn) {
    const path = stored();
    return path ? repository.follow(path, fn) : () => {};
}
