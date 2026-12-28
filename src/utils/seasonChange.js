/** Starting a new season, and taking yourself back to the one before. */
import { ALL_SCOPES, OFFICIAL, myScope, openDepthCharts, removeChart, rowsPath } from '../data/depthChartStore';
import {
    AUTHORS, BOARDS_COLLECTION, SEASONS, SETTINGS, allOf, leaveSeason, moveToSeason, oneOf, readMembers, write,
} from './records';
import { MAINTAINERS, holderOf, release, roleId } from '../data/holding';
import { boardFields, seasonFields } from '../data/fieldNames';
import { draftLead, removeDraft } from '../data/draftStore';
import { ensureAllPlayers } from './seasonPlayers';
import { initialiseSeason, openSetup } from './seasonInit';
import { createOfficialBoards } from './officialBoards';
import { listBoards } from './boardRegistry';
import { listSeasons, moveShow, setOwnSeason, setViewedSeason, showSeason, workingSeason } from './seasons';
import { removeOwnDraft } from '../data/ownDraft';
import { repository } from '../data/repository';
import { amAdmin } from './people';
import { editRefusal, getCurrentUser } from './permissions';

/** Signed in, access not yet checked: what they started now would be a visitor's, and vanish. */
const unchecked = () => (getCurrentUser()?.unconfirmed ? editRefusal() : null);

/**
 * Rolls the season over. The outgoing season's boards freeze and stay in
 * history. It creates NO boards: a new season starts empty and you make the
 * boards you want with createBoard, because who is scouting this year is a
 * decision, not something to infer from who scouted last year. Carrying last
 * year's placements forward would be worse still — a draft class is entirely
 * new players, so it would assert judgements about people nobody has watched.
 */
const UNREAD = 'Could not read what is stored, so nothing was changed. Try again.';

const STAGES = ['rosterState', 'fa_state_v1'];

export async function startSeason(year) {
    const n = Number(year);
    if (!Number.isInteger(n) || n < 2000 || n > 2999) return null;
    if (unchecked()) throw new Error(unchecked().message);

    const from = workingSeason();
    const show = showSeason();
    const stored = () => listSeasons({ all: true }).find(s => s.year === n);
    // Starting a scrapped year again deletes what is left in it: asked of the
    // store now, as somebody may have reopened it since this page loaded it.
    if (repository.isExpert() && stored()?.status === 'scrapped') {
        await repository.reread(SEASONS);
        if (repository.loadFailed(SEASONS)) throw new Error(UNREAD);
    }
    const found = stored();
    const scrapped = found?.status === 'scrapped';
    // Already working there, or an older season: that is for looking at.
    if (found && !scrapped && from && n <= from.year) return null;

    const expert = repository.isExpert();
    // What somebody starts who is no expert is theirs, in their browser, until the
    // same year is there for everybody.
    const theirs = expert ? {} : { madeHere: true };
    // Keyed by year, so two experts rolling over at once make one season.
    const season = found
        ? { ...found, status: 'open', ...(scrapped && !expert ? { ...theirs, marked: false } : {}) }
        : { id: `s_${n}`, year: n, status: 'open', createdAt: new Date().toISOString(), ...theirs };

    // What is carried over, and what must not be written over, is read before
    // anything is written.
    await Promise.all([openDepthCharts(from?.id), openDepthCharts(season.id), openSetup(season.id)]);
    const unread = [from?.id, season.id].filter(Boolean)
        .flatMap(id => STAGES.map(stage => rowsPath(stage, id)))
        .some(path => repository.loadFailed(path));
    if (unread) throw new Error(UNREAD);

    // Written down before there is anything newer to mistake for it.
    if (expert && show && !repository.get(SETTINGS, 'show') && await amAdmin()) await moveShow(show.id);
    if (expert && scrapped) await clearLeftovers(season.id);
    if (!found || scrapped) await write(SEASONS, seasonFields, season);

    initialiseSeason(season.id, { carryRosterFrom: from?.id ?? null });
    // Before the flag below, as for whoever the creator carried over.
    if (expert && (!found || scrapped)) await createOfficialBoards(season.id, from?.id);
    if (!found && expert) {
        // Flagged last: from here on clients load only the players it uses, so
        // whoever it carried over has to be marked first.
        season.marked = true;
        await write(SEASONS, seasonFields, season);
    }

    await enterSeason(season, from?.id);
    return season;
}

/**
 * A scrap that broke off after hiding the season left charts and picks behind.
 * Mine go only where the list says I left: no entry means nobody knows.
 */
async function clearLeftovers(seasonId) {
    const me = repository.identity();
    const list = await readMembers(seasonId);
    const lead = draftLead(seasonId);
    const held = stage => {
        const holder = holderOf(MAINTAINERS, roleId(seasonId, stage));
        return !!holder && holder !== me;
    };
    await ensureAllPlayers();
    await Promise.all(STAGES.filter(stage => !held(stage)).map(stage => removeChart(stage, seasonId, OFFICIAL)));
    if (list?.[me] === false) {
        await Promise.all(STAGES.map(stage => removeChart(stage, seasonId, me)));
        removeOwnDraft(seasonId);
    }
    if (!lead || lead === me) await removeDraft(seasonId);
}

/** Puts this person in a season: their board, the shared one, their pointer. */
async function enterSeason(season, left) {
    const me = repository.identity();
    const author = me ? oneOf(AUTHORS, 'author', me) : null;
    const boards = listBoards(season.id, { all: true });

    // A fixed id each, so arriving twice or at once makes one board.
    const board = (id, fields) => write(BOARDS_COLLECTION, boardFields, {
        id, ownerId: null, seasonId: season.id,
        createdAt: new Date().toISOString(), ...(repository.isExpert() ? {} : { madeHere: true }), ...fields,
    });
    if (!boards.some(b => !b.authorId)) {
        // A visitor's has an id of its own: under the experts' it would give way to theirs.
        const own = !repository.isExpert();
        await board(`b_consensus_${season.id}${own ? '_mine' : ''}`, {
            slug: own ? 'consensus-mine' : 'consensus', label: own ? String(season.year) : 'Consensus',
            authorId: null, visibility: 'public', order: 0,
        });
    }
    if (repository.isExpert() && author && !boards.some(b => b.authorId === me)) {
        await board(`b_${me}_${season.id}`, {
            slug: author.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'board',
            label: author.name, authorId: me, ownerId: me, visibility: 'expert', order: boards.length + 1,
        });
    }

    if (!repository.isExpert()) setOwnSeason(season.id);
    else if (me) await moveToSeason(me, left, season.id);

    setViewedSeason(season.id);
}

/**
 * Who else is working in a season. A record with no season of its own is
 * nobody who has signed in since there were seasons to choose.
 */
function othersIn(seasonId) {
    if (!repository.isExpert()) return [];
    const me = repository.identity();
    return allOf(AUTHORS, 'author')
        .filter(a => a.id !== me && !a.deactivated && a.season === seasonId);
}

export const othersWorkingIn = seasonId => othersIn(seasonId).length > 0;

/**
 * The same for somebody who is no expert: only what is theirs goes. A season
 * they started goes with everything in it; from one that is there for everybody,
 * their own charts and draft.
 */
async function leaveAsVisitor(outgoing, previous) {
    const sid = outgoing.id;
    removeOwnDraft(sid);
    const boards = new Set(outgoing.madeHere
        ? listBoards(sid, { all: true }).filter(b => b.madeHere).map(b => b.id) : []);
    const mine = `/scopes/${myScope()}/`;
    // Asked now: forgetting drops what is held in memory, the seasons with it.
    const show = showSeason()?.id;
    await repository.forget((path, id) => {
        if (!outgoing.madeHere) return path.startsWith(`seasons/${sid}/charts/`) && path.includes(mine);
        return path.startsWith(`seasons/${sid}/`) || (path === SEASONS && id === sid)
            || (path === 'draft_state' && id === sid)
            || (path === BOARDS_COLLECTION && boards.has(id))
            || (path.startsWith('boards/') && boards.has(path.split('/')[1]));
    });
    setOwnSeason(previous.id === show ? null : previous.id);
    setViewedSeason(previous.id);
    return { ok: true, dropped: outgoing, now: previous, scrapped: !!outgoing.madeHere };
}

/**
 * Takes this person back to the season before. The last one out scraps it: it
 * is hidden, then its charts go and its picks come off the players.
 */
export async function scrapSeason() {
    if (unchecked()) return { ok: false, reason: 'unconfirmed' };
    const outgoing = workingSeason();
    if (!outgoing) return { ok: false, reason: 'no-current-season' };
    const previous = listSeasons().find(s => s.year < outgoing.year);
    if (!previous) return { ok: false, reason: 'nothing-underneath' };
    if (!repository.isExpert()) return leaveAsVisitor(outgoing, previous);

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
    const kept = stage => holderOf(MAINTAINERS, roleId(outgoing.id, stage));
    if (last && STAGES.some(stage => kept(stage) && kept(stage) !== repository.identity())) {
        return { ok: false, reason: 'maintainer-held' };
    }

    await openDepthCharts(outgoing.id);
    if (STAGES.some(stage => repository.loadFailed(rowsPath(stage, outgoing.id)))) {
        return { ok: false, reason: 'unread' };
    }
    // Draft facts live on players, and only resident ones can be seen. Loaded
    // before anything is wiped, as this fails when offline.
    if (last) await ensureAllPlayers();

    // Hidden first, as one write: refused, and nothing is deleted.
    const me = repository.identity();
    try {
        await leaveSeason(me, outgoing.id, previous.id, { hide: last });
    } catch (err) {
        return { ok: false, reason: 'not-hidden', message: await whyNot(err, outgoing.id) };
    }

    // Rosters and free agency build on the season before, so those made here go:
    // this person's on every rollback, the official ones with the last out.
    // Players and rankings stay.
    await Promise.all(STAGES.map(stage => removeChart(stage, outgoing.id, last ? ALL_SCOPES : myScope())));
    removeOwnDraft(outgoing.id);

    if (last) {
        await removeDraft(outgoing.id);
        // His roles go with it, or a season started again would stay held.
        ['consensus', ...STAGES].forEach(key => release(MAINTAINERS, roleId(outgoing.id, key)));
        if (repository.get(SETTINGS, 'show')?.s === outgoing.id) await moveShow(previous.id);
    }

    setViewedSeason(previous.id);
    return { ok: true, dropped: outgoing, now: previous, scrapped: last };
}

/** The database's answer, and who is listed in the season now. */
async function whyNot(err, seasonId) {
    const me = repository.identity();
    const list = await readMembers(seasonId) ?? {};
    const names = Object.keys(list).filter(id => id !== me && list[id])
        .map(id => oneOf(AUTHORS, 'author', id)?.name ?? 'somebody');
    return names.length ? `${err.message} In this season: ${names.join(', ')}.` : err.message;
}
