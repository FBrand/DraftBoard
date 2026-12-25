/** Which season there is, which the show is in, and which one you work in. */
import { ALL_SCOPES, myScope, openDepthCharts, removeChart, rowsPath } from '../data/depthChartStore';
import { AUTHORS, BOARDS_COLLECTION, SEASONS, SETTINGS, allOf, oneOf, write } from './records';
import { MAINTAINERS, holderOf, release, roleId } from '../data/holding';
import { authorFields, boardFields, seasonFields } from '../data/fieldNames';
import { draftLead, removeDraft } from '../data/draftStore';
import { ensureAllPlayers } from './seasonPlayers';
import { initialiseSeason, openSetup } from './seasonInit';
import { listBoards } from './boardRegistry';
import { removeOwnDraft } from '../data/ownDraft';
import { repository } from '../data/repository';
import { amAdmin } from './people';
import { setSeasonSource } from './appSettings';

export function listSeasons({ all = false } = {}) {
    // Sorted here rather than by the repository: the store's field is `y`, and
    // a query naming `year` would silently order by nothing. A scrapped season
    // is hidden, not deleted.
    return allOf(SEASONS, 'season')
        .filter(s => all || s.status !== 'scrapped')
        .sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
}

/**
 * The season the show is in: what the live draft runs in and the audience sees.
 * Stored as a pointer an expert moves on purpose.
 */
export function showSeason() {
    const seasons = listSeasons();
    const pointed = repository.get(SETTINGS, 'show')?.s;
    return seasons.find(s => s.id === pointed)
        // No pointer yet: a project from before there was one.
        ?? seasons.find(s => s.status === 'current')
        ?? seasons[0] ?? null;
}

export function moveShow(seasonId) {
    if (!seasonId) return Promise.resolve();
    const first = repository.get(SETTINGS, 'show')?.f ?? showSeason()?.id ?? seasonId;
    return repository.commit(SETTINGS, [{
        id: 'show', doc: { s: seasonId, f: first, by: repository.identity(), at: new Date().toISOString() },
    }]);
}

/** The show's season once the pointer has been read; only then can it be seen to move. */
export const readShow = () => (repository.hasRead(SETTINGS) ? showSeason() : null);

export function followShow(onChange) {
    if (!repository.isLive()) return () => {};
    const stops = [repository.follow(SETTINGS, onChange), repository.follow(SEASONS, onChange)];
    return () => stops.forEach(stop => stop());
}

/**
 * The season the person at this screen is working in: an expert's own, which
 * nobody else moving on changes; otherwise the show's.
 */
export function workingSeason() {
    const me = repository.identity();
    const record = me ? repository.get(AUTHORS, me) : null;
    const own = record?.[authorFields.map.season]
        ?? (record ? repository.get(SETTINGS, 'show')?.f : null);
    return listSeasons().find(s => s.id === own) ?? showSeason();
}

export function currentSeason() {
    return workingSeason();
}

const VIEWED_KEY = 'viewed_season_v1';

setSeasonSource({
    get: () => viewedSeason(),
    setRoundSizes: (sizes) => repository.commit(SEASONS, [{
        id: viewedSeason().id, doc: seasonFields.lean({ roundSizes: sizes }), merge: true,
    }]),
});

/**
 * Which season you are LOOKING at. Looking at another season changes nothing
 * about which one you work in.
 */
export function viewedSeason() {
    let stored = null;
    try { stored = localStorage.getItem(VIEWED_KEY); } catch { /* ignore */ }
    const found = stored ? listSeasons().find(s => s.id === stored) : null;
    if (found) return found;

    // Settled once per person for the life of the page: somebody moving the
    // show must not switch the season under what is already on screen.
    const who = repository.identity();
    if (settled?.who === who) {
        const held = listSeasons().find(s => s.id === settled.id);
        if (held) return held;
    }
    const season = currentSeason();
    // Neither the pointer nor an expert's own season is known before it is read.
    const known = repository.hasRead(SETTINGS) && repository.hasRead(SEASONS)
        && (!repository.isExpert() || !!repository.get(AUTHORS, who));
    if (season && known) settled = { who, id: season.id };
    return season;
}

let settled = null;

export function setViewedSeason(seasonId) {
    try {
        if (!seasonId) localStorage.removeItem(VIEWED_KEY);
        else localStorage.setItem(VIEWED_KEY, seasonId);
    } catch { /* ignore */ }
    return viewedSeason();
}

/**
 * Rolls the season over. The outgoing season's boards freeze and stay in
 * history. It creates NO boards: a new season starts empty and you make the
 * boards you want with createBoard, because who is scouting this year is a
 * decision, not something to infer from who scouted last year. Carrying last
 * year's placements forward would be worse still — a draft class is entirely
 * new players, so it would assert judgements about people nobody has watched.
 */
const UNREAD = 'Could not read what is stored, so nothing was changed. Try again.';

export async function startSeason(year) {
    const n = Number(year);
    if (!Number.isInteger(n) || n < 2000 || n > 2999) return null;

    const from = workingSeason();
    const show = showSeason();
    const found = listSeasons({ all: true }).find(s => s.year === n);
    const scrapped = found?.status === 'scrapped';
    // Already working there, or an older season: that is for looking at.
    if (found && !scrapped && from && n <= from.year) return null;

    // Keyed by year, so two experts rolling over at once make one season.
    const season = found
        ? { ...found, status: 'open' }
        : { id: `s_${n}`, year: n, status: 'open', createdAt: new Date().toISOString() };

    // What is carried over, and what must not be written over, is read before
    // anything is written.
    await Promise.all([openDepthCharts(from?.id), openDepthCharts(season.id), openSetup(season.id)]);
    const unread = [from?.id, season.id].filter(Boolean)
        .flatMap(id => ['rosterState', 'fa_state_v1'].map(stage => rowsPath(stage, id)))
        .some(path => repository.loadFailed(path));
    if (unread) throw new Error(UNREAD);

    // Written down before there is anything newer to mistake for it.
    if (show && !repository.get(SETTINGS, 'show') && await amAdmin()) await moveShow(show.id);
    if (!found || scrapped) await write(SEASONS, seasonFields, season);

    initialiseSeason(season.id, { carryRosterFrom: from?.id ?? null });
    if (!found) {
        // Flagged last: from here on clients load only the players it uses, so
        // whoever it carried over has to be marked first.
        season.marked = true;
        await write(SEASONS, seasonFields, season);
    }

    await enterSeason(season);
    return season;
}

/** Puts this person in a season: their board, the shared one, their pointer. */
async function enterSeason(season) {
    const me = repository.identity();
    const author = me ? oneOf(AUTHORS, 'author', me) : null;
    const boards = listBoards(season.id, { all: true });

    // A fixed id each, so arriving twice or at once makes one board.
    const board = (id, fields) => write(BOARDS_COLLECTION, boardFields, {
        id, ownerId: null, seasonId: season.id,
        createdAt: new Date().toISOString(), ...fields,
    });
    if (!boards.some(b => !b.authorId)) {
        await board(`b_consensus_${season.id}`, {
            slug: 'consensus', label: 'Consensus', authorId: null, visibility: 'public', order: 0,
        });
    }
    if (repository.isLive() && author && !boards.some(b => b.authorId === me)) {
        await board(`b_${me}_${season.id}`, {
            slug: author.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'board',
            label: author.name, authorId: me, ownerId: me, visibility: 'expert', order: boards.length + 1,
        });
    }

    if (repository.isLive() && author) await setWorkingSeason(me, season.id);
    // With nobody else to speak for, the show is wherever this person is.
    if (!repository.isLive()) await moveShow(season.id);

    setViewedSeason(season.id);
}

const setWorkingSeason = (authorId, seasonId) => repository.commit(AUTHORS, [{
    id: authorId, doc: authorFields.lean({ season: seasonId }), merge: true,
}]);

/**
 * Who else is working in a season. A record with no season of its own is
 * nobody who has signed in since there were seasons to choose.
 */
function othersIn(seasonId) {
    if (!repository.isLive()) return [];
    const me = repository.identity();
    return allOf(AUTHORS, 'author')
        .filter(a => a.id !== me && !a.deactivated && a.season === seasonId);
}

export const othersWorkingIn = seasonId => othersIn(seasonId).length > 0;

/**
 * Takes this person back to the season before. The last one out scraps it: it
 * is hidden and its picks come off the players, and nothing else is deleted.
 */
export async function scrapSeason() {
    const outgoing = workingSeason();
    if (!outgoing) return { ok: false, reason: 'no-current-season' };
    const previous = listSeasons().find(s => s.year < outgoing.year);
    if (!previous) return { ok: false, reason: 'nothing-underneath' };

    // Somebody may have arrived since this page was loaded.
    await repository.reread(AUTHORS);
    if (repository.loadFailed(AUTHORS)) return { ok: false, reason: 'unread' };
    const last = !othersIn(outgoing.id).length;
    const lead = draftLead(outgoing.id);
    if (last && lead && lead !== repository.identity()) return { ok: false, reason: 'lead-held' };
    // Removing the season the show is in moves the show, which is an admin's to do.
    if (last && repository.get(SETTINGS, 'show')?.s === outgoing.id && !await amAdmin()) {
        return { ok: false, reason: 'show-season' };
    }
    const stages = ['rosterState', 'fa_state_v1'];
    const kept = stage => holderOf(MAINTAINERS, roleId(outgoing.id, stage));
    if (last && stages.some(stage => kept(stage) && kept(stage) !== repository.identity())) {
        return { ok: false, reason: 'maintainer-held' };
    }

    // Rosters and free agency build on the season before, so those made here go:
    // this person's on every rollback, the official ones with the last out.
    // Players and rankings stay.
    await openDepthCharts(outgoing.id);
    if (stages.some(stage => repository.loadFailed(rowsPath(stage, outgoing.id)))) {
        return { ok: false, reason: 'unread' };
    }
    // Draft facts live on players, and only resident ones can be seen. Loaded
    // before anything is wiped, as this fails when offline.
    if (last) await ensureAllPlayers();
    await Promise.all(stages.map(stage => removeChart(stage, outgoing.id, last ? ALL_SCOPES : myScope())));
    removeOwnDraft(outgoing.id);

    if (last) {
        await removeDraft(outgoing.id);
        await write(SEASONS, seasonFields, { ...outgoing, status: 'scrapped' });
        // His roles go with it, or a season started again would stay held.
        ['consensus', ...stages].forEach(key => release(MAINTAINERS, roleId(outgoing.id, key)));
        if (repository.get(SETTINGS, 'show')?.s === outgoing.id) await moveShow(previous.id);
    }

    const me = repository.identity();
    if (repository.isLive() && me && oneOf(AUTHORS, 'author', me)) await setWorkingSeason(me, previous.id);
    setViewedSeason(previous.id);
    return { ok: true, dropped: outgoing, now: previous, scrapped: last };
}
