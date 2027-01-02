/**
 * Putting published work back from a backup file: an expert their own places,
 * an admin everything the rules let them write. A list of differences first,
 * place by place; nothing is written that was not ticked, and nothing that is in
 * the database and not in the file is deleted.
 *
 * A backup is older by nature, so what the database holds otherwise has most
 * likely changed since: that is offered apart from what is missing, and never
 * ticked. A place the database could not be read for is offered not at all.
 *
 * A board is its id, and one that exists is never copied: its holder in the
 * database decides who may write it.
 */
import { repository } from '../data/repository';
import { readLive } from '../data/everything';
import { MAINTAINERS, claim, holderOf, release, roleId } from '../data/holding';
import { DRAFT_STATE, putDraftState } from '../data/draftStore';
import { boardFields, only, playerFields, seasonFields } from '../data/fieldNames';
import { entriesPath, putEntries } from '../data/boardEntries';
import { accessPath, askAccess, putChart, setChartVisibility, visibilitySaid } from '../data/depthChartStore';
import { landed } from '../data/landed';
import { createStoredBoard, holdBoard, invitePerson, makeAdmin, mergeStored, putSeasons, putSettings, settingFields, unremoveBoard } from './records';
import { PLAYER_KEYS, putPlayers } from './playerRegistry';
import { addToSeasons } from './seasonPlayers';
import { correctPlayers, inWords } from './oldBackup';
import { removeFromSeasons } from './prospects';
import { hiddenPath, writeHidden } from '../data/prospectStore';
import { writeSetup } from '../data/setupStore';
import { writeStage } from '../data/stageStore';
import { putRemarks } from './evaluations';
import { amAdmin } from './people';
import { workingSeason } from './seasons';
import { collections } from './backupFile';
import { isSettingKey, writeSettings } from './appStorage';
import { ownDrafts, ownDraftRead, restoreOwnDraft } from '../data/ownDraft';

// Boards an admin created for somebody and has not yet let go.
const HELD = 'restore_held_v1';
const held = () => {
    try { return new Set(JSON.parse(localStorage.getItem(HELD)) ?? []); } catch { return new Set(); }
};
const note = (id, on) => {
    const all = held();
    if (on) all.add(id); else all.delete(id);
    localStorage.setItem(HELD, JSON.stringify([...all]));
};

// A season's own lists: what a restore calls them, and who writes them.
const SEASON_LISTS = {
    prospect_hidden: ['Removed players', (season, id, doc) => writeHidden(season, id, doc)],
    setup: ['Season setup', (season, id, doc) => writeSetup(season, id, doc)],
    stages: ['Stages', (season, id, doc) => writeStage(id, season, doc.value)],
};
const SEASON_LIST = /^seasons\/([^/]+)\/(prospect_hidden|setup|stages)$/;
const CHART = /^seasons\/([^/]+)\/charts\/([^/]+)\/scopes\/([^/]+)\/(rows|bands)$/;
const REMARKS = /^evaluations\/([^/]+)\/remarks$/;
const STAGES = { rosterState: 'roster', fa_state_v1: 'free agency' };

const sorted = v => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object'
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v);
const equal = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

/** An expert has a new uid in a new project: found again by their address, ids that hold it included. */
function mapped(data, live) {
    const byEmail = new Map(Object.entries(live.authors ?? {}).filter(([, a]) => a.e).map(([id, a]) => [a.e, id]));
    const moves = [], waiting = new Set();
    Object.entries(data.authors ?? {}).forEach(([id, a]) => {
        if (live.authors?.[id] || !a.e) return;
        if (byEmail.has(a.e)) moves.push([id, byEmail.get(a.e)]);
        else waiting.add(id);
    });
    const text = moves.reduce((s, [from, to]) => s.split(from).join(to), JSON.stringify(data));
    return { data: JSON.parse(text), waiting };
}

/** One step of a restore: `put`, by whoever writes this, where there is anything to. */
const step = async (path, docs, put) => {
    if (Object.keys(docs).length) await landed([path], () => put(docs));
};

// Written by many: a file may not put a whole one of these over what is held.
const SHARED = new Set(['players', 'settings', 'draft_state']);

/** What a restore may write of one unsent change. The team is an admin's to say. */
function writable(path, id, doc, admin) {
    if (path === 'players') return only(doc, PLAYER_KEYS);
    // Never who leads.
    if (path === 'draft_state') return only(doc, new Set(['value']));
    if (path !== 'settings') return doc;
    const kept = settingFields(id, doc);
    if (!admin) delete kept.session_team_v1;
    return kept;
}

// What a restore handles, in the words a person uses.
const KINDS = [[/^players$/, 'player'], [/^seasons$/, 'season'], [/^boards(\/[^/]+\/entries)?$/, 'board'],
    [/^settings$/, 'setting'], [/^draft_state$/, 'draft clock'], [SEASON_LIST, 'season list'], [CHART, 'chart'], [REMARKS, 'remark']];

const SEEN = { private: 'private', expert: 'visible to experts', public: 'visible to everybody' };

/** Who leads the draft is never taken from a file, only its clock. */
const clock = docs => Object.fromEntries(Object.entries(docs ?? {}).map(([id, d]) => [id, { value: d.value ?? {} }]));

/** Takes a role for as long as `act` needs it, where it was not held already. */
async function holding(collection, id, what, act) {
    await repository.reread(collection);
    const had = holderOf(collection, id) === repository.identity();
    if (!had) {
        await new Promise((resolve) => { if (!claim(collection, id, resolve)) resolve(); });
        if (holderOf(collection, id) !== repository.identity()) throw new Error(`somebody else ${what}`);
    }
    try {
        await act();
    } finally {
        if (!had) await new Promise((resolve) => { if (!release(collection, id, resolve)) resolve(); });
    }
}
const inRole = (season, key, act) => holding(MAINTAINERS, roleId(season, key), 'holds the publishing role', act);

/**
 * The places of a version 2 file that differ from the database, each with how
 * to restore it, or why not here.
 *
 * @returns {Promise<Array<{key: string, label: string, kind: 'missing'|'different', count: number, on: boolean, blocked?: string, apply?: Function}>>}
 */
export async function restorePlan(parsed) {
    const file = collections(parsed.data ?? {});
    // Their own unsent changes. A removal is not something a restore does.
    const asked = parsed.owner?.id === repository.identity() ? (parsed.unsent ?? []).filter(w => w.doc) : [];
    asked.forEach(w => collections({ [w.collection]: { [w.id]: w.doc } }));
    const { data: live, copy, missing: unread } = await readLive([...new Set([...Object.keys(file), ...asked.map(w => w.collection)])]);
    const { data, waiting } = mapped(file, live);
    const me = repository.identity();
    const admin = await amAdmin();
    // One change per document, the refused and so older one first: none of them is lost.
    const byDoc = new Map();
    [...asked].sort((a, b) => !!b.refused - !!a.refused).forEach((w) => {
        const key = `${w.collection}/${w.id}`;
        const held = byDoc.get(key);
        byDoc.set(key, held && w.merge ? { ...held, doc: { ...held.doc, ...w.doc } } : w);
    });
    // Of each change only what a restore may write: nothing else is compared or called restored.
    const unsent = [...byDoc.values()].map(w => ({ ...w, doc: writable(w.collection, w.id, w.doc, admin) })).filter(w => Object.keys(w.doc).length);
    const sent = new Map(unsent.map(w => [`${w.collection}/${w.id}`, w]));
    // The file's players before any change is laid on them.
    const original = { ...data.players };
    const read = new Set(Object.keys(parsed.read ?? {}));
    const partial = [];
    unsent.forEach(({ collection: path, id, doc, merge }) => {
        const now = live[path]?.[id];
        const docs = (data[path] ??= {});
        // A change of some fields needs the whole record to lie on: the database's, or the
        // file's where the file read that collection. Without one it would make a stump.
        if (merge && !now && !(read.has(path) && docs[id])) {
            const kind = KINDS.find(([of]) => of.test(path))?.[1];
            const named = [docs[id], doc].map(d => d?.[playerFields.map.name] ?? d?.[boardFields.map.label]).find(Boolean);
            if (kind) partial.push({ path, id, kind, name: named ?? `a ${kind}` });
            delete docs[id];
            return;
        }
        // A change is laid on what the database holds now, and on the file's copy only where it
        // holds nothing. A whole record of a shared kind cannot be told apart from older fields:
        // only where there is none.
        if (merge) docs[id] = { ...(now ?? writable(path, id, docs[id] ?? {}, admin)), ...doc };
        else docs[id] = now && SHARED.has(path) ? now : doc;
    });
    // Entries, charts and remarks were looked for under what is there now. What
    // lies under something deleted is still stored, and must not pass for gone.
    const under = Object.keys(data).filter(path => !(path in copy) && path.includes('/'));
    for (let i = 0; i < under.length; i += 40) {
        await Promise.all(under.slice(i, i + 40).map(async (path) => {
            await repository.ready(path, { quiet: true }).catch(() => {});
            if (repository.loadFailed(path)) unread.push(path);
            else live[path] = repository.published(path);
        }));
    }
    const year = id => seasonFields.fat(data.seasons?.[id] ?? live.seasons?.[id] ?? {}).year ?? id;
    // A pick is restored only onto a number nobody holds, once the other unsent changes are made:
    // a swap takes it from one and gives it to the other.
    const { draftPick: PICK, draftYear: YEAR, mergedInto: MERGED } = playerFields.map;
    const picks = unsent.filter(w => w.collection === 'players' && PICK in w.doc);
    // With what this restore brings back: for an admin, the file's players the database lacks.
    const after = { ...(admin ? original : {}), ...live.players };
    unsent.filter(w => w.collection === 'players').forEach(({ id }) => { if (data.players?.[id]) after[id] = data.players[id]; });
    const takenPicks = [];
    picks.filter(w => w.doc[PICK] != null).forEach(({ id, doc }) => {
        const of = after[id]?.[YEAR];
        const held = Object.entries(after).some(([other, p]) => other !== id && !p[MERGED] && p[PICK] === doc[PICK] && p[YEAR] === of);
        if (!held) return;
        takenPicks.push({ id, pick: doc[PICK], name: data.players?.[id]?.[playerFields.map.name] ?? id });
        // The change is not made. A lost player still comes back as the file has them, without
        // that number.
        if (live.players?.[id] || !original[id] || !read.has('players')) delete data.players?.[id];
        else {
            const { [PICK]: filed, ...rest } = original[id];
            data.players[id] = filed === doc[PICK] ? rest : original[id];
        }
    });
    const clears = id => sent.get(`players/${id}`)?.doc[PICK] === null;
    /**
     * Their unsent ones by themselves, one refused again not taking the rest with
     * it; and of a shared record that is there, only the fields of the change.
     */
    const restoreTo = async (path, docs, put) => {
        const own = Object.keys(docs).filter(id => sent.has(`${path}/${id}`));
        await step(path, Object.fromEntries(Object.entries(docs).filter(([id]) => !own.includes(id))), put);
        const refused = [];
        // A pick is cleared before it is given to another, and not given where that failed.
        if (path === 'players') own.sort((a, b) => clears(b) - clears(a));
        const stayed = new Set();
        for (const id of own) {
            const { doc, merge } = sent.get(`${path}/${id}`);
            if (path === 'players' && stayed.has(doc[PICK])) {
                refused.push(`pick ${doc[PICK]} is taken`);
                continue;
            }
            const changesOnly = merge && SHARED.has(path) && live[path]?.[id];
            try {
                await step(path, { [id]: docs[id] }, changesOnly ? () => mergeStored(path, id, doc) : put);
            } catch (err) {
                if (err.unanswered) throw err;
                if (path === 'players' && clears(id)) stayed.add(live.players?.[id]?.[PICK]);
                refused.push(err.message);
            }
        }
        if (refused.length) throw new Error(refused.join('; '));
    };
    if (data.draft_state) data.draft_state = clock(data.draft_state);
    if (live.draft_state) live.draft_state = clock(live.draft_state);
    // None in a project that holds no season yet: then the database takes any.
    const working = workingSeason()?.id;
    const name = uid => data.authors?.[uid]?.n ?? live.authors?.[uid]?.n ?? 'somebody';
    const closed = season => (working && season !== working ? `open ${year(season)} first` : undefined);
    const unreadable = paths => (paths.some(p => unread.includes(p)) ? 'could not be read from the database' : undefined);

    /** What of `path` the database lacks, and what it holds otherwise. */
    const diff = (path, of = data[path]) => {
        const gone = {}, other = {};
        Object.entries(of ?? {}).forEach(([id, doc]) => {
            const now = live[path]?.[id];
            if (!now) gone[id] = doc;
            else if (!equal(now, doc)) other[id] = doc;
        });
        return { missing: gone, different: other };
    };

    const places = [];
    const place = (key, label, kind, count, apply, blocked, unticked, details) => {
        if (!count) return;
        places.push({
            key: `${key}:${kind}`, label, kind, count, apply, ...(details ? { details } : {}),
            on: kind === 'missing' && !!apply && !blocked && !unticked,
            ...(blocked ? { blocked } : {}),
        });
    };
    /** Two lines for a place: what is missing, and what is there otherwise. */
    const both = (key, label, change, apply, blocked) => ['missing', 'different'].forEach((kind) => {
        const docs = change[kind];
        place(key, label, kind, Object.keys(docs).length, apply && (() => apply(docs)), blocked);
    });

    if (admin) {
        both('seasons', 'Seasons', diff('seasons'), docs => restoreTo('seasons', docs, putSeasons), unreadable(['seasons']));
        if (parsed.oldLocal) places.filter(p => p.key === 'seasons:missing').forEach((p) => { p.on = false; });
        both('settings', 'Settings', diff('settings'), docs => restoreTo('settings', docs, putSettings), unreadable(['settings']));
        // A pick in the show's draft is the draft lead's to write.
        const show = live.settings?.show?.s ?? data.settings?.show?.s;
        both('players', 'Players', diff('players'), (docs) => {
            const write = () => restoreTo('players', docs, all => putPlayers(all, live.players));
            const picked = Object.values(docs).some(p => p[playerFields.map.draftPick] != null && p[playerFields.map.draftYear] === year(show));
            return picked ? holding(DRAFT_STATE, show, 'leads the draft', write) : write();
        }, unreadable(['players']));
    }

    if (admin) {
        for (const path of Object.keys(data)) {
            const [, season, list] = SEASON_LIST.exec(path) ?? [];
            if (!season) continue;
            const [label, write] = SEASON_LISTS[list];
            const change = diff(path);
            // A removal undone since the file was written stays undone, unless the season is gone.
            const unticked = list === 'prospect_hidden' && !!live.seasons?.[season];
            for (const kind of ['missing', 'different']) {
                const docs = change[kind];
                place(path, `${label} ${year(season)}`, kind, Object.keys(docs).length, () => restoreTo(path, docs, async (all) => {
                    for (const [id, doc] of Object.entries(all)) await write(season, id, doc);
                }), unreadable([path]), unticked);
            }
        }
        // Each address for itself and never ticked: somebody removed since would come back.
        // The rules take an invite in the name of whoever sends it, so that is who it says.
        const mine = live.authors?.[me]?.e;
        const authorOf = email => Object.entries(live.authors ?? {}).find(([, a]) => a.e === email)?.[0] ?? null;
        for (const [path, label, give] of [
            ['email2author', 'Invite', email => invitePerson(email, mine, authorOf(email))],
            ['admins', 'Admin rights of', (email, doc) => makeAdmin(email, true, doc.addedBy ?? mine)],
        ]) {
            Object.entries(diff(path).missing).forEach(([email, doc]) => {
                place(`${path}/${email}`, `${label} ${email}`, 'missing', 1, () => give(email, doc), unreadable([path]), true);
            });
        }
    }

    partial.forEach(({ path, id, kind, name }) => {
        place(`part:${path}/${id}`, name, 'missing', 1, undefined, `the file does not hold the whole ${kind}`);
    });
    takenPicks.forEach(({ id, pick, name }) => place(`pick:${id}`, name, 'different', 1, undefined, `pick ${pick} is taken`));

    if (!admin) {
        // Of what any expert writes, their own unsent changes and nothing else of the file's.
        const own = (path, but = []) => Object.fromEntries(Object.entries(data[path] ?? {})
            .filter(([id]) => sent.has(`${path}/${id}`) && !but.includes(id)));
        const offer = (path, label, docs, put) => both(path, label, diff(path, docs), change => restoreTo(path, change, put), unreadable([path]));
        offer('players', 'Players', own('players'), all => putPlayers(all, live.players));
        offer('settings', 'Settings', own('settings', ['show']), putSettings);
        const show = live.settings?.show?.s;
        if (show && holderOf(DRAFT_STATE, show) === me) offer('draft_state', 'The official draft\'s clock', own('draft_state'), putDraftState);
    }

    // Players they added in the old app: any expert may create one, and their board names him.
    if (!admin && parsed.oldLocal) {
        const added = diff('players').missing;
        place('players', 'Players you added', 'missing', Object.keys(added).length, () => restoreTo('players', added, putPlayers), unreadable(['players']));
    }
    // Corrections made to players in the old app: any expert may write a player.
    const fixes = parsed.corrections ?? [];
    place('corrections', 'Player corrections from the old app', 'different', fixes.length,
        () => landed(['players'], async () => {
            const alike = await correctPlayers(fixes);
            if (alike.length) throw new Error(`not made for ${alike.join(', ')}, as two players would be alike`);
        }), unreadable(['players']), true, fixes.map(inWords));
    Object.entries(parsed.removed ?? {}).forEach(([season, list]) => {
        place(`removed:${season}`, `Players you had removed from ${year(season)}`, 'different', list.length,
            () => landed(['players', hiddenPath(season)], () => removeFromSeasons({ [season]: list })),
            unreadable(['players']), true, list.map(p => p.name));
    });
    // Who they typed into a class in the old app, after the players themselves.
    const added = parsed.added ?? {};
    place('added', 'Players you had added to the class', 'missing', Object.values(added).flat().length,
        () => landed(['players'], () => addToSeasons(added)), unreadable(['players']));
    // A season only the file has: its boards and charts wait for it.
    // For an admin restoring a new file, the season comes with the same list.
    const unknownSeason = season => ((!admin || parsed.oldLocal) && data.seasons?.[season] && !live.seasons?.[season]
        ? `${year(season)} is not in the database: ${admin ? 'restore the season first' : 'an admin restores it first'}` : undefined);

    for (const [id, stored] of Object.entries(data.boards ?? {})) {
        const board = boardFields.fat(stored);
        const now = live.boards?.[id] ? boardFields.fat(live.boards[id]) : null;
        const path = entriesPath(id);
        const change = diff(path);
        const missing = Object.keys(change.missing).length;
        const label = `${board.label}${board.authorId ? "'s" : ''} board ${year(board.seasonId)}`;
        const why = unreadable(['boards', path]) ?? unknownSeason(board.seasonId) ?? closed(board.seasonId);
        const create = holder => landed(['boards'], () => createStoredBoard(id, stored, holder));
        const hold = holder => landed(['boards'], () => holdBoard(id, holder));
        const rank = docs => restoreTo(path, docs, all => putEntries(id, all));

        // Deleted since the file was written: brought back whole, by whoever held it.
        if (now?.removed) {
            if (now.ownerId === me) {
                place(path, `${label} (deleted)`, 'missing', missing + 1, async () => {
                    await landed(['boards'], () => unremoveBoard(id));
                    await rank({ ...change.missing, ...change.different });
                }, why);
            }
            continue;
        }

        if (!board.authorId) {
            // What they changed on the show's board in the old app is theirs, not the show's: never by itself.
            if (parsed.oldLocal) {
                const changes = { ...change.missing, ...change.different };
                place(path, `Your changes to the shared board ${year(board.seasonId)} from the old app`, 'different', Object.keys(changes).length,
                    admin ? () => inRole(board.seasonId, 'consensus', () => rank(changes)) : undefined,
                    admin ? why : 'only an admin can write the shared board');
                continue;
            }
            if (!admin) continue;
            const inOffice = act => inRole(board.seasonId, 'consensus', act);
            if (now) both(path, label, change, docs => inOffice(() => rank(docs)), why);
            else {
                place(path, label, 'missing', missing + 1, () => inOffice(async () => {
                    await create(null);
                    await rank(change.missing);
                }), why);
            }
            continue;
        }
        const theirs = board.ownerId === me || (!board.ownerId && board.authorId === me);
        const left = admin && now?.ownerId === me && held().has(id);
        if (now) {
            const holds = now.ownerId === me;
            const free = !now.ownerId && theirs;
            const refused = holds || free ? why
                : now.ownerId ? `${theirs ? 'yours in the file, now ' : ''}held by ${name(now.ownerId)}` : 'nobody holds it: they can claim and restore it';
            const written = async (docs) => {
                if (free) await hold(me);
                await rank(docs);
                // Created by an earlier restore that broke off before letting go.
                if (left) { await hold(null); note(id, false); }
            };
            if (left) {
                // Theirs to finish, whatever is still to write.
                place(path, label, 'missing', missing + 1, () => written({ ...change.missing, ...change.different }), refused);
            } else both(path, label, change, holds || free ? written : undefined, refused);
        } else if (theirs) {
            place(path, label, 'missing', missing + 1, async () => {
                await create(me);
                await rank(change.missing);
            }, why);
        } else if (admin) {
            place(path, label, 'missing', missing + 1, async () => {
                note(id, true);
                try {
                    await create(me);
                } catch (err) {
                    // Nothing was created: a board they claim later is theirs to keep.
                    note(id, false);
                    throw err;
                }
                await rank(change.missing);
                await hold(null);
                note(id, false);
            }, waiting.has(board.authorId) ? `waiting for ${name(board.authorId)}'s first sign-in` : why);
        }
    }

    const charts = new Map();
    Object.keys(data).forEach((path) => {
        const [, season, stage, scope] = CHART.exec(path) ?? [];
        if (!season) return;
        const key = `${season}/${stage}/${scope}`;
        const chart = charts.get(key) ?? charts.set(key, { season, stage, scope, parts: [] }).get(key);
        chart.parts.push([path, diff(path)]);
    });
    for (const [key, { season, stage, scope, parts }] of charts) {
        const why = unreadable(parts.map(([path]) => path)) ?? unknownSeason(season) ?? closed(season);
        const kind = `${STAGES[stage] ?? stage} ${year(season)}`;
        // Where nobody has said who may see your chart, the file does, and the line says so.
        // Where that cannot be read, a private chart could come back for everybody: not restored.
        let seen = null, silent = false, hidden;
        if (scope === me) {
            askAccess(season);
            await repository.ready(accessPath(season), { quiet: true }).catch(() => {});
            if (repository.loadFailed(accessPath(season))) hidden = 'could not be read from the database';
            else if (!visibilitySaid(stage, season)) {
                const said = data[accessPath(season)]?.[`${stage}_${me}`]?.v;
                silent = !SEEN[said];
                seen = silent ? 'expert' : said;
            }
        }
        ['missing', 'different'].forEach((which) => {
            const count = parts.reduce((n, [, c]) => n + Object.keys(c[which]).length, 0);
            const all = async () => {
                if (seen) await landed([accessPath(season)], () => setChartVisibility(stage, season, seen));
                for (const [path, c] of parts) await restoreTo(path, c[which], docs => putChart(path, docs));
            };
            // The old app had no private charts, so there is nothing to bring back into view.
            if (scope === me) place(key, `Your ${kind}${seen ? `, ${SEEN[seen]}` : ''}`, which, count, all, why ?? hidden, silent && !parsed.oldLocal);
            else if (scope === 'official') {
                if (admin) place(key, `Official ${kind}`, which, count, () => inRole(season, stage, all), why);
            } else place(key, `${name(scope)}'s ${kind}`, which, count, undefined, `only ${name(scope)} can restore it`);
        });
    }

    const remarks = { missing: [], different: [] };
    const paths = Object.keys(data).filter(path => REMARKS.test(path));
    paths.forEach((path) => {
        const doc = data[path][me];
        if (!doc) return;
        const now = live[path]?.[me];
        if (!now) remarks.missing.push([path, doc]);
        else if (!equal(now, doc)) remarks.different.push([path, doc]);
    });
    ['missing', 'different'].forEach(kind => place('remarks', 'Your remarks', kind, remarks[kind].length, async () => {
        for (const [path, doc] of remarks[kind]) await landed([path], () => putRemarks(path, me, doc));
    }, unreadable(paths)));

    if (admin) both('draft_state', 'The official draft\'s clock', diff('draft_state'), docs => restoreTo('draft_state', docs, putDraftState), unreadable(['draft_state']));

    // Their own file also holds what only their browser had. Ticked only where this one has nothing of it.
    const drafts = Object.entries(parsed.drafts ?? {});
    const settings = Object.entries(parsed.settings ?? {}).filter(([k]) => isSettingKey(k));
    if (parsed.owner?.id === me) {
        // Each by itself: any browser that has opened the app has view settings.
        const held = await ownDrafts();
        const where = repository.isExpert() ? '' : ' in this browser';
        const blocked = ownDraftRead() ? undefined : 'could not be read from the database';
        drafts.filter(([season, doc]) => !equal(held[season], doc)).forEach(([season, doc]) => {
            place(`draft:${season}`, `Your own draft of ${year(season)}${where}`, held[season] ? 'different' : 'missing', 1,
                () => restoreOwnDraft(season, doc), blocked);
        });
        const other = settings.filter(([k, v]) => typeof v === 'string' && localStorage.getItem(k) !== v);
        place('browser', 'View settings of this browser', other.some(([k]) => localStorage.getItem(k) !== null) ? 'different' : 'missing', other.length,
            () => writeSettings(other));
    }
    return places;
}

/** Restores the places given, in order; one that fails does not stop the rest. */
export async function restorePlaces(places) {
    const done = [], failed = [], unanswered = [];
    for (const { label, apply } of places.filter(p => p.apply && !p.blocked)) {
        try {
            await apply();
            done.push(label);
        } catch (err) {
            // Unanswered is not refused: the write is still queued and may arrive.
            if (err.unanswered) unanswered.push(label);
            else failed.push(`${label}: ${err.message}`);
        }
    }
    return { done, failed, unanswered };
}
