/**
 * Which season there is, which the show is in, and which one you work in.
 * Starting and leaving one is seasonChange.js, so that everybody who only asks
 * does not load what changing needs.
 */
import { AUTHORS, SEASONS, SETTINGS, allOf, joinMembers, patch, readMembers, setSetting, saveViewed } from './records';
import { authorFields, seasonFields } from '../data/fieldNames';
import { repository } from '../data/repository';
import { setSeasonSource } from './appSettings';

export function listSeasons({ all = false } = {}) {
    // Sorted here rather than by the repository: the store's field is `y`, and
    // a query naming `year` would silently order by nothing. A scrapped season
    // is hidden, not deleted.
    return allOf(SEASONS, 'season')
        .filter(s => all || s.status !== 'scrapped')
        // A season somebody made as a visitor is nothing to them as an expert: it is
        // not there for everybody, and starting that year must create it.
        .filter(s => !(s.madeHere && repository.isExpert()))
        .sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
}

/**
 * The season the show is in: what the live draft runs in and the audience sees.
 * Stored as a pointer an expert moves on purpose.
 */
export function showSeason() {
    // A season a visitor started is never the show's, pointer or none.
    const seasons = listSeasons().filter(s => !s.madeHere);
    const pointed = repository.get(SETTINGS, 'show')?.s;
    return seasons.find(s => s.id === pointed)
        // No pointer yet: a project from before there was one.
        ?? seasons.find(s => s.status === 'current')
        ?? seasons[0] ?? null;
}

export function moveShow(seasonId) {
    if (!seasonId) return Promise.resolve();
    const first = repository.get(SETTINGS, 'show')?.f ?? showSeason()?.id ?? seasonId;
    return setSetting('show', { s: seasonId, f: first, by: repository.identity(), at: new Date().toISOString() });
}

/** The show's season once the pointer has been read; only then can it be seen to move. */
export const readShow = () => (repository.hasRead(SETTINGS) ? showSeason() : null);

export function followShow(onChange) {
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
    const theirs = record?.[authorFields.map.season]
        ?? (record ? repository.get(SETTINGS, 'show')?.f : null);
    // Somebody who is no expert keeps the season they work in to themselves.
    const own = repository.isExpert() ? theirs : ownSeason() ?? theirs;
    return listSeasons().find(s => s.id === own) ?? showSeason();
}

/** An expert working in a season without being on its list is put on it. */
export async function joinSeasonList() {
    const me = repository.identity();
    if (!repository.isExpert() || !repository.get(AUTHORS, me)) return;
    const season = workingSeason();
    if (!season) return;
    const list = await readMembers(season.id);
    if (list && list[me] !== true) await joinMembers(season.id, me);
}

const OWN_KEY = 'own_season_v1';
const ownSeason = () => {
    try { return localStorage.getItem(OWN_KEY); } catch { return null; }
};
export function setOwnSeason(seasonId) {
    try {
        if (seasonId) localStorage.setItem(OWN_KEY, seasonId);
        else localStorage.removeItem(OWN_KEY);
    } catch { /* a full browser keeps the show's */ }
}

export function currentSeason() {
    return workingSeason();
}

const VIEWED_KEY = 'viewed_season_v1';

setSeasonSource({
    get: () => viewedSeason(),
    setRoundSizes: sizes => patch(SEASONS, seasonFields, viewedSeason().id, { roundSizes: sizes }),
});

/**
 * Which season you are LOOKING at. Looking at another season changes nothing
 * about which one you work in.
 */
export function viewedSeason() {
    let local = null;
    try { local = localStorage.getItem(VIEWED_KEY); } catch { /* ignore */ }
    const find = id => (id ? listSeasons().find(s => s.id === id) : null);
    const who = repository.identity();
    // An expert's is in their record; the browser's copy stands in until that is read.
    const record = myRecord();
    if (!record && find(local)) return find(local);

    // Settled once per person for the life of the page: neither the show moving nor
    // another device may switch the season under what is already on screen.
    if (settled?.who === who) {
        const held = find(settled.id);
        if (held) return held;
    }
    const season = (record && find(authorFields.fat(record).viewed ?? local)) || currentSeason();
    // Neither the pointer nor an expert's own season is known before it is read.
    const known = repository.hasRead(SETTINGS) && repository.hasRead(SEASONS)
        && (!repository.isExpert() || !!repository.get(AUTHORS, who));
    if (season && known) settled = { who, id: season.id };
    return season;
}

let settled = null;

const myRecord = () => (repository.isExpert() ? repository.get(AUTHORS, repository.identity()) : null);

const keepViewed = (seasonId) => {
    try {
        if (!seasonId) localStorage.removeItem(VIEWED_KEY);
        else localStorage.setItem(VIEWED_KEY, seasonId);
    } catch { /* ignore */ }
};

/**
 * The choice made in the app, before the reload that shows it: an expert's is in
 * their record first, or the next page reads the one from before. Nothing on the
 * open page moves. Throws where the database does not take it.
 */
export async function chooseSeason(seasonId) {
    const record = myRecord();
    if (record && (authorFields.fat(record).viewed ?? null) !== seasonId) {
        await saveViewed(repository.identity(), seasonId);
    }
    keepViewed(seasonId);
}

export function setViewedSeason(seasonId) {
    keepViewed(seasonId);
    const record = myRecord();
    if (record && (authorFields.fat(record).viewed ?? null) !== (seasonId ?? null)) {
        patch(AUTHORS, authorFields, repository.identity(), { viewed: seasonId ?? null });
    }
    settled = null;
    return viewedSeason();
}
