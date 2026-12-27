/**
 * Putting published work back from a backup file: an expert their own places,
 * an admin everything the rules let them write. A list of differences first,
 * place by place; nothing is written that was not ticked, and nothing that is in
 * the database and not in the file is deleted.
 *
 * A board is its id, and one that exists is never copied: its holder in the
 * database decides who may write it.
 */
import { repository } from '../data/repository';
import { readEverything } from '../data/everything';
import { MAINTAINERS, claim, holderOf, release, roleId } from '../data/holding';
import { DRAFT_STATE } from '../data/draftStore';
import { boardFields, seasonFields } from '../data/fieldNames';
import { entriesPath } from '../data/boardEntries';
import { amAdmin } from './people';
import { workingSeason } from './seasons';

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

/** One step of a restore: written, and there, or it throws. */
async function write(path, docs, { merge } = {}) {
    const changes = Object.entries(docs).map(([id, doc]) => ({ id, doc, merge }));
    if (!changes.length) return;
    await repository.commit(path, changes);
    if (!repository.isLanded([path])) throw new Error('the database did not take it');
}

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
 * @returns {Promise<Array<{key: string, label: string, count: number, on: boolean, blocked?: string, apply?: Function}>>}
 */
export async function restorePlan(parsed) {
    const { data: live } = await readEverything();
    const { data, waiting } = mapped(parsed.data ?? {}, live);
    const me = repository.identity();
    const admin = await amAdmin();
    const working = workingSeason()?.id;
    const taken = Date.parse(parsed.exportedAt ?? '') || Date.now();
    const name = uid => data.authors?.[uid]?.n ?? live.authors?.[uid]?.n ?? 'somebody';
    const year = id => seasonFields.fat(data.seasons?.[id] ?? live.seasons?.[id] ?? {}).year ?? id;

    /** What of `path` the database lacks or holds otherwise. `newer`: changed there since the file. */
    const diff = (path) => {
        const docs = {};
        let newer = false;
        Object.entries(data[path] ?? {}).forEach(([id, doc]) => {
            const now = live[path]?.[id];
            if (now && equal(now, doc)) return;
            docs[id] = doc;
            if ((now?.e ?? now?.u ?? 0) > taken) newer = true;
        });
        return { docs, newer, count: Object.keys(docs).length };
    };

    const places = [];
    const place = (key, label, { count, newer }, apply, extra = {}) => {
        if (!count) return;
        places.push({
            key, label, count, apply,
            on: !!apply && !newer && !extra.blocked,
            ...(newer ? { newer: true } : {}), ...extra,
        });
    };

    if (admin) {
        const seasons = diff('seasons'), players = diff('players'), settings = diff('settings');
        place('seasons', 'Seasons', seasons, () => write('seasons', seasons.docs));
        // A pick in the show's draft is the draft lead's to write.
        const show = live.settings?.show?.s;
        const picked = Object.values(players.docs).some(p => p.k != null && p.y === year(show));
        place('players', 'Players', players, picked
            ? () => holding(DRAFT_STATE, show, 'leads the draft', () => write('players', players.docs))
            : () => write('players', players.docs));
        place('settings', 'Settings', settings, () => write('settings', settings.docs));
    }

    for (const [id, stored] of Object.entries(data.boards ?? {})) {
        const board = boardFields.fat(stored);
        const now = live.boards?.[id] ? boardFields.fat(live.boards[id]) : null;
        const path = entriesPath(id);
        const change = diff(path);
        const label = `${board.label}'s board ${year(board.seasonId)}`;
        // The database takes rankings only for the season the writer works in.
        const closed = board.seasonId !== working ? `open ${year(board.seasonId)} first` : undefined;
        const create = holder => write('boards', { [id]: { ...stored, [boardFields.map.ownerId]: holder } });
        const hold = holder => write('boards', { [id]: { [boardFields.map.ownerId]: holder } }, { merge: true });

        if (!board.authorId) {
            if (!admin) continue;
            place(path, `${board.label} board ${year(board.seasonId)}`, now ? change : { ...change, count: change.count + 1 },
                () => inRole(board.seasonId, 'consensus', async () => {
                    if (!now) await create(null);
                    await write(path, change.docs);
                }), { blocked: closed });
            continue;
        }
        const theirs = board.ownerId === me || (!board.ownerId && board.authorId === me);
        const left = admin && now?.ownerId === me && held().has(id);
        if (now) {
            const holds = now.ownerId === me;
            const free = !now.ownerId && theirs;
            const why = holds || free ? closed
                : now.ownerId ? `${theirs ? 'yours in the file, now ' : ''}held by ${name(now.ownerId)}` : 'nobody holds it: they can claim and restore it';
            place(path, label, left ? { ...change, count: change.count + 1, newer: false } : change, holds || free ? async () => {
                if (free) await hold(me);
                await write(path, change.docs);
                // Created by an earlier restore that broke off before letting go.
                if (left) { await hold(null); note(id, false); }
            } : undefined, { blocked: why });
        } else if (theirs) {
            place(path, label, { ...change, count: change.count + 1 }, async () => {
                await create(me);
                await write(path, change.docs);
            }, { blocked: closed });
        } else if (admin) {
            place(path, label, { ...change, count: change.count + 1 }, async () => {
                note(id, true);
                await create(me);
                await write(path, change.docs);
                await hold(null);
                note(id, false);
            }, { blocked: waiting.has(board.authorId) ? `waiting for ${name(board.authorId)}'s first sign-in` : closed });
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
    charts.forEach(({ season, stage, scope, parts }, key) => {
        const change = { count: parts.reduce((n, [, c]) => n + c.count, 0), newer: parts.some(([, c]) => c.newer) };
        const all = async () => { for (const [path, c] of parts) await write(path, c.docs); };
        const kind = `${STAGES[stage] ?? stage} ${year(season)}`;
        if (scope === me) place(key, `Your ${kind}`, change, all);
        else if (scope === 'official') {
            if (admin) place(key, `Official ${kind}`, change, () => inRole(season, stage, all));
        } else place(key, `${name(scope)}'s ${kind}`, change, undefined, { blocked: `only ${name(scope)} can restore it` });
    });

    const mine = [];
    Object.keys(data).forEach((path) => {
        if (!REMARKS.test(path)) return;
        const doc = data[path][me];
        if (doc && !equal(doc, live[path]?.[me])) mine.push([path, doc]);
    });
    place('remarks', 'Your remarks', { count: mine.length }, async () => {
        for (const [path, doc] of mine) await write(path, { [me]: doc });
    });

    if (admin) {
        const change = diff('draft_state');
        place('draft_state', 'The live draft\'s clock', change, () => write('draft_state', change.docs));
    }
    return places;
}

/** Restores the places given, in order; one that fails does not stop the rest. */
export async function restorePlaces(places) {
    const done = [], failed = [];
    for (const { label, apply } of places.filter(p => p.apply && !p.blocked)) {
        try {
            await apply();
            done.push(label);
        } catch (err) {
            failed.push(`${label}: ${err.message}`);
        }
    }
    return { done, failed };
}
