/**
 * A file of the old local app, which held its whole data under its own ids,
 * turned into what differs from the published data: that is this person's work.
 *
 * An id from there says nothing here: seasons are told by their year, boards by
 * season and slug, players by the one matcher. Anybody without a perfect match who
 * concerns their work is a question for the person; nothing is left out unasked.
 * Its one chart per stage and season becomes their own.
 *
 * The old app filled itself with data older than what is published now: only
 * what it changed afterwards is theirs. It wrote each collection in one go, so
 * the filling is each one's first run of nearly equal stamps, where that run
 * starts when the season did; a collection rewritten later is all theirs.
 */
import { boardFields, entryFields, playerFields, seasonFields, slotFields } from '../data/fieldNames';
import { match } from './matchPlayer';
import { nameKey } from './nameMatcher';
import { isSettingKey } from './appStorage';
import { boardRecord } from './boardRegistry';

const ENTRIES = /^boards\/([^/]+)\/entries$/;
const CHART = /^seasons\/([^/]+)\/charts\/([^/]+)\/(?:scopes\/([^/]+)\/)?(rows|bands)$/;
const REMARKS = /^evaluations\/([^/]+)\/remarks$/;
const STAGES = /^seasons\/([^/]+)\/stages$/;

/** Whether a version 1 file holds the old app's whole data, not somebody's own work. */
export const isOldLocal = data => Object.keys(data).some(k => k.startsWith('db_') && !/^db_own_.+_v1$/.test(k));

// What somebody may have corrected on a player's record; team and draft follow from charts and drafts.
const CORRECTABLE = ['name', 'position', 'school', 'athleticMatrixTotal', 'athleticMatrixPosition'];

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sorted = value => (Array.isArray(value) ? value.map(sorted) : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(k => [k, sorted(value[k])])) : value);

const e = entryFields.map;
/** Where a player stands is one part of an entry; every other field its own. */
const PLACE = [e.round, e.tier, e.withinGroup, e.cleared];

/** The parts of an old entry that differ from the published one. */
function changedParts(doc, theirs) {
    const out = {};
    const changed = field => !same(doc[field] ?? null, theirs[field] ?? null);
    new Set([...Object.keys(doc), ...Object.keys(theirs)]).forEach((field) => {
        if (field === e.updatedAt || PLACE.includes(field) || !changed(field)) return;
        // Every entry is written with a position; leaving it out is not clearing it.
        if (field === e.position && doc[field] === undefined) return;
        out[field] = doc[field] ?? null;
    });
    if (PLACE.some(changed)) PLACE.forEach((field) => { out[field] = doc[field] ?? null; });
    return out;
}

/** The published entry with those parts over it; a null is one taken away. */
export function withParts(theirs, parts) {
    const out = { ...theirs };
    Object.entries(parts).forEach(([field, value]) => {
        if (value === null) delete out[field]; else out[field] = value;
    });
    return out;
}

/**
 * A visitor's changes to published boards, as copies of those boards with the
 * changes made: nothing of theirs lies over a board of the experts'.
 */
export function asCopies(own, published, me) {
    const out = { ...own };
    Object.entries(own).forEach(([path, changes]) => {
        const id = ENTRIES.exec(path)?.[1];
        const board = id && published.boards?.[id];
        if (!board) return;
        const b = boardFields.fat(board);
        const copy = `${id}_mine`;
        out.boards = {
            ...out.boards,
            [copy]: boardFields.lean(boardRecord({ from: b, slug: `${b.slug}-mine`, label: `${b.label} (mine)`, authorId: me, maker: me, madeHere: true })),
        };
        const entries = { ...published[path] };
        Object.entries(changes).forEach(([player, parts]) => { entries[player] = withParts(entries[player] ?? {}, parts); });
        out[`boards/${copy}/entries`] = entries;
        delete out[path];
    });
    return out;
}

/** The players of the published data anybody can be taken to be. */
export const playersOf = published => Object.entries(published.players ?? {})
    .map(([id, doc]) => ({ ...playerFields.fat(doc), id }))
    .filter(p => !p.mergedInto);

/** The file's own player a name means: the perfect match, else the only one of that name. */
export function ownIdOf(entered, players) {
    const { exactMatch, matches } = match(entered, { players });
    const named = matches.filter(m => nameKey(m.player.name) === nameKey(entered.name));
    return exactMatch?.id ?? (named.length === 1 ? named[0].player.id : null);
}

const hashed = text => [...text].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261).toString(36);

/**
 * Who was typed in under "+ Add Players" and who was removed, per season of the
 * file, by the file's id for them. The old app named them in the season's stage
 * and made a record only at its next load: without one here, they are given one.
 */
function staged(file) {
    const own = playersOf(file);
    const typed = {}, hidden = {};
    Object.entries(file).forEach(([path, docs]) => {
        const season = STAGES.exec(path)?.[1];
        if (!season) return;
        const year = seasonFields.fat(file.seasons?.[season] ?? {}).year;
        const idOf = (p) => {
            const entered = { name: p.name, position: p.position ?? '', school: p.school ?? '', ...(year ? { draftYear: year } : {}) };
            const known = ownIdOf(entered, own);
            if (known) return known;
            // The same for every run over this file: the answers are filed by it.
            const id = `p_old${hashed(JSON.stringify([season, p.name, p.position, p.school]))}`;
            file.players = { ...file.players, [id]: playerFields.lean(entered) };
            return id;
        };
        const state = docs.prospects_v1?.value;
        (state?.players ?? []).forEach(p => (typed[season] ??= []).push(idOf(p)));
        (state?.hidden ?? []).forEach(p => (hidden[season] ??= []).push(idOf(p)));
    });
    // A record marked as removed, which names no season: each the file has.
    own.filter(p => p.hidden).forEach(p => Object.keys(file.seasons ?? {}).forEach(season => (hidden[season] ??= []).push(p.id)));
    return { typed, hidden };
}

/** Whether a record of this collection was changed after the collection was filled. `born`: when its season started. */
function since(docs, born) {
    const stamps = Object.values(docs ?? {}).map(d => d?.[entryFields.map.updatedAt]).filter(Boolean).sort((a, b) => a - b);
    // Nothing left from the filling: everything here was written since.
    if (born && stamps[0] - born > 600_000) return () => true;
    let filled = stamps[0] ?? 0;
    for (const at of stamps) {
        if (at - filled > 1_000) break;
        filled = at;
    }
    return doc => (doc?.[entryFields.map.updatedAt] ?? 0) > filled;
}

/**
 * @param {Record<string, string>} data  the file's entries: `db_<path>` and settings
 * @param {Record<string, object>} published  path -> id -> document, as stored
 * @param {string} me  who takes the file
 * @param {Record<string, string|object|null>} [choices]  the answers, by the file's
 *   player id: a published id, a new player's {name, position, school}, or null
 *   to leave them out
 * @returns {{own: object, drafts: object, settings: object, questions: object[], added: object, removed: object, corrections: object[], taken: string}}
 *   `added`: season -> ids to mark as of its class (utils/seasonPlayers)
 *   `removed`: season -> {id, name} they had taken out; offered, like `corrections`
 *   `corrections`: what differs on records they changed; offered, never taken by itself
 */
export function fromOldLocal(data, published, me, choices = {}) {
    const file = {}, settings = {};
    Object.entries(data).forEach(([key, value]) => {
        if (key.startsWith('db_')) file[key.slice(3)] = JSON.parse(value);
        else if (isSettingKey(key)) settings[key] = value;
    });
    const born = id => Date.parse(seasonFields.fat(file.seasons?.[id] ?? {}).createdAt ?? '') || 0;
    const playerChanged = since(file.players, Math.min(...Object.keys(file.seasons ?? {}).map(born).filter(Boolean), Infinity));
    const own = {};
    const put = (path, id, doc) => { (own[path] ??= {})[id] = doc; };

    // Seasons by year. One the published data does not have is theirs alone.
    const year = doc => seasonFields.fat(doc).year;
    const seasons = {};
    Object.entries(file.seasons ?? {}).forEach(([id, doc]) => {
        const there = Object.entries(published.seasons ?? {}).find(([, d]) => year(d) === year(doc))?.[0];
        seasons[id] = there ?? id;
        if (!there) put('seasons', id, { ...doc, [seasonFields.map.madeHere]: true });
    });

    // What the old app knew of a player is older than what is published. Only a perfect match is taken.
    const registry = playersOf(published);
    const { typed, hidden } = staged(file);
    const players = {}, unmatched = {}, left = new Set(), resembles = new Set();
    Object.entries(file.players ?? {}).forEach(([id, doc]) => {
        const { id: _fileId, ...row } = playerFields.fat(doc);
        const { exactMatch, matches } = match(row, { players: registry });
        if (exactMatch) { players[id] = exactMatch.id; return; }
        if (matches.length) resembles.add(id);
        const answer = choices[id];
        if (typeof answer === 'string') players[id] = answer;
        else if (answer === null) left.add(id);
        else {
            const typed = Object.fromEntries(['name', 'position', 'school'].map(k => [k, answer?.[k]]).filter(([, v]) => v));
            unmatched[id] = answer ? playerFields.lean({ ...playerFields.fat(doc), ...typed }) : doc;
        }
    });
    const player = id => players[id] ?? id;

    const corrections = [];
    Object.entries(players).forEach(([id, published_]) => {
        const doc = file.players[id];
        const there = published.players?.[published_];
        if (!there || !playerChanged(doc)) return;
        const mine = playerFields.fat(doc), theirs = playerFields.fat(there);
        const changes = Object.fromEntries(CORRECTABLE
            .filter(k => mine[k] != null && mine[k] !== '' && mine[k] !== theirs[k]).map(k => [k, mine[k]]));
        if (!Object.keys(changes).length) return;
        const was = Object.fromEntries(Object.keys(changes).map(k => [k, theirs[k] ?? null]));
        corrections.push({ id: published_, name: theirs.name, changes, was });
    });

    // Boards by season and slug.
    const boards = {}, voices = {}, isPublished = {};
    const theirs = Object.entries(published.boards ?? {});
    Object.entries(file.boards ?? {}).forEach(([id, doc]) => {
        const b = boardFields.fat(doc);
        const season = seasons[b.seasonId] ?? b.seasonId;
        // Only where exactly one board is meant: two may share a slug, and then it is their own.
        const alike = theirs.filter(([, d]) => boardFields.fat(d).slug === b.slug && boardFields.fat(d).seasonId === season);
        const there = alike.length === 1 ? alike[0] : undefined;
        boards[id] = there?.[0] ?? id;
        // A board they made has no file it was filled from: all of it is theirs, also once it is here.
        isPublished[id] = !!there && !!doc.f;
        voices[id] = there ? boardFields.fat(there[1]).authorId : null;
        if (!there) {
            voices[id] = me;
            put('boards', id, boardFields.lean(boardRecord({ from: b, seasonId: season, authorId: me, maker: me, madeHere: true })));
        }
    });

    const charts = {};
    Object.entries(file).forEach(([path, docs]) => {
        const entries = ENTRIES.exec(path), chart = CHART.exec(path), remarks = REMARKS.exec(path);
        if (entries) {
            const board = boards[entries[1]] ?? entries[1];
            const at = `boards/${board}/entries`;
            const changed = since(docs, born(boardFields.fat(file.boards?.[entries[1]] ?? {}).seasonId));
            Object.entries(docs).forEach(([id, doc]) => {
                const now = published[at]?.[player(id)];
                const { [entryFields.map.updatedAt]: when, ...entry } = doc;
                // On a published board only what they changed; on their own, all but who they never placed.
                if (isPublished[entries[1]] ? !changed(doc) : unmatched[id] && entry.r == null && !entry.g) return;
                if (left.has(id)) return;
                if (!now) { put(at, player(id), doc); return; }
                const { [entryFields.map.updatedAt]: _then, ...stored } = now;
                const kept = changedParts(entry, stored);
                // A null is a field they cleared, which is a change too.
                if (Object.keys(kept).length) put(at, player(id), { ...kept, ...(when ? { [entryFields.map.updatedAt]: when } : {}) });
            });
        } else if (chart) {
            const [, season, stage, scope = '', kind] = chart;
            (((charts[`${season}/${stage}`] ??= { season, stage, scopes: {} }).scopes[scope] ??= {}))[kind] = docs;
        } else if (remarks) {
            if (left.has(remarks[1])) return;
            const who = player(remarks[1]);
            const at = `evaluations/${who}/remarks`;
            // Said already, by whoever: the old app filed them by board.
            const said = new Set(Object.values(published[at] ?? {}).flatMap(seasonsOf => Object.values(seasonsOf)
                .flatMap(kinds => Object.values(kinds).flat().map(r => r?.t))));
            Object.entries(docs).forEach(([board, bySeason]) => {
                const voice = voices[board] === me || voices[board] == null ? me : null;
                const fresh = Object.fromEntries(Object.entries(bySeason).map(([season, kinds]) => [seasons[season] ?? season,
                    Object.fromEntries(Object.entries(kinds).map(([k, list]) => [k, (list ?? []).filter(r => !said.has(r?.t))]).filter(([, l]) => l.length))])
                    .filter(([, kinds]) => Object.keys(kinds).length));
                if (Object.keys(fresh).length) put(at, voice ?? me, fresh);
            });
        }
    });

    Object.values(charts).forEach(({ season, stage, scopes }) => {
        // Their own where the file has one beside the official: that is what they saw.
        const kinds = scopes[Object.keys(scopes).find(s => s !== 'official')] ?? scopes.official;
        const here = seasons[season] ?? season;
        // Where somebody was left out; not a difference from the official chart.
        const holes = new Set();
        const halves = Object.entries(kinds).map(([kind, docs]) => {
            const moved = Object.fromEntries(Object.entries(docs).map(([id, doc]) => [id, Array.isArray(doc?.s)
                ? { ...doc, s: doc.s.map((slot, i) => {
                    const who = slot?.[slotFields.map.playerId];
                    if (!who) return slot;
                    if (!left.has(who)) return { ...slot, [slotFields.map.playerId]: player(who) };
                    holes.add(`${id}:${i}`);
                    return null;
                }) }
                : doc]));
            const official = published[`seasons/${here}/charts/${stage}/scopes/official/${kind}`] ?? {};
            // The rows as laid out and who stands where; names and arrival are the registry's to say.
            const shape = all => sorted(Object.fromEntries(Object.entries(all).filter(([id]) => id !== 'meta')
                .map(([id, doc]) => {
                    const slots = (doc.s ?? []).map((s, i) => (s && !holes.has(`${id}:${i}`) ? [s[slotFields.map.playerId], s[slotFields.map.zone]] : null));
                    while (slots.length && !slots.at(-1)) slots.pop();
                    const { s: _slots, [entryFields.map.updatedAt]: _when, ...row } = doc;
                    return [id, { ...row, s: slots }];
                })
                // An empty reserve or cuts list is the same as none.
                .filter(([, row]) => kind === 'rows' || row.s.length)));
            return { kind, moved, differs: !same(shape(moved), shape(official)) };
        });
        if (!halves.some(h => h.differs)) return;
        // Rows and bands together: a chart is read from one scope, reserve and cuts with it.
        halves.forEach(({ kind, moved }) => Object.entries(moved).forEach(([id, doc]) => put(
            `seasons/${here}/charts/${stage}/scopes/${me}/${kind}`, id,
            // A list has no empty places; a row's are its positions.
            kind === 'bands' && Array.isArray(doc?.s) ? { ...doc, s: doc.s.filter(Boolean) } : doc)));
    });

    const drafts = draftsOf(file, published, seasons, players, playerChanged, left);
    // A draft worked on alone was kept apart, and stands as it is.
    Object.entries(data).forEach(([key, value]) => {
        const season = /^own_draft_(.+)$/.exec(key)?.[1];
        if (!season) return;
        const draft = JSON.parse(value);
        drafts[seasons[season] ?? season] = {
            ...draft, draftedPlayers: (draft.draftedPlayers ?? []).filter(p => !left.has(p.playerId))
                .map(p => ({ ...p, playerId: player(p.playerId) })),
        };
    });
    // Who they added to a season's class, where that season does not have them yet.
    const added = {};
    Object.entries(typed).forEach(([season, ids]) => {
        const here = seasons[season] ?? season;
        const wanted = [...new Set(ids.filter(id => !left.has(id)).map(player))]
            .filter(id => !playerFields.fat(published.players?.[id] ?? {}).inPools?.includes(here));
        if (wanted.length) added[here] = wanted;
    });

    // Who they removed, where that season still has them.
    const removed = {}, meant = new Set();
    Object.entries(hidden).forEach(([season, ids]) => {
        const here = seasons[season] ?? season;
        const gone = published[`seasons/${here}/prospect_hidden`] ?? {};
        // Somebody like nobody published is in no season here.
        ids.filter(id => resembles.has(id)).forEach(id => meant.add(id));
        const wanted = [...new Set(ids.map(id => players[id]).filter(id => published.players?.[id] && !gone[id]))]
            .map(id => ({ id, name: playerFields.fat(published.players[id]).name }));
        if (wanted.length) removed[here] = wanted;
    });

    // Whoever their work names without a perfect match: asked about, and once
    // answered as new, taken along as a player of their own.
    const named = JSON.stringify([own, drafts, added]);
    const questions = [];
    Object.entries(unmatched).forEach(([id, doc]) => {
        const used = named.includes(id);
        if (!used && !meant.has(id)) return;
        if (used) put('players', id, doc);
        if (id in choices) return;
        const { name, position = '', school = '', draftYear = null } = playerFields.fat(doc);
        questions.push({ at: id, name, position, school, draftYear });
    });
    return { own, drafts, settings, questions, added, removed, corrections, taken: summary(own, drafts) };
}

/** What was taken, in words, so that a person sees what is missing. */
function summary(own, drafts) {
    const of = test => Object.entries(own).filter(([path]) => test(path));
    const count = (n, one) => (n ? `${n} ${one}${n === 1 ? '' : 's'}` : null);
    const entries = of(path => ENTRIES.test(path)).flatMap(([, docs]) => Object.values(docs));
    const charts = [...new Set(of(path => CHART.test(path)).map(([path]) => (path.includes('rosterState') ? 'your roster' : 'your free agency')))];
    const picks = Object.values(drafts).reduce((n, d) => n + (d.draftedPlayers?.length ?? 0), 0);
    const got = [
        count(Object.keys(own.boards ?? {}).length, 'board'),
        count(entries.filter(e => e.g).length, 'tag'),
        count(entries.filter(e => e.r != null).length, 'ranking'),
        ...charts,
        picks ? `a draft with ${count(picks, 'pick')}` : null,
        count(Object.keys(own.players ?? {}).length, 'added player'),
        count(of(path => REMARKS.test(path)).length, 'remarked player'),
    ].filter(Boolean).join(', ');
    return `Taken: ${got || 'nothing you had changed'}.`;
}

/** The picks the file holds where they are not the published ones: a draft of their own. */
function draftsOf(file, published, seasons, players, changed, left) {
    const out = {};
    Object.entries(file.seasons ?? {}).forEach(([id, doc]) => {
        const { year } = seasonFields.fat(doc);
        const picks = (all, idOf) => Object.entries(all ?? {}).map(([pid, p]) => ({ id: idOf(pid), ...playerFields.fat(p) }))
            .filter(p => p.draftYear === year && (p.draftPick != null || p.isUdfa))
            .sort((a, b) => (a.draftPick ?? Infinity) - (b.draftPick ?? Infinity));
        const all = picks(file.players, pid => pid);
        const mine = all.filter(p => !left.has(p.id)).map(p => ({ ...p, id: players[p.id] ?? p.id }));
        // The pick of somebody left out is not a difference either.
        const holes = new Set(all.filter(p => left.has(p.id) && p.draftPick != null).map(p => p.draftPick));
        const there = picks(published.players, pid => pid).filter(p => !holes.has(p.draftPick));
        const key = list => list.map(p => [p.id, p.draftPick, p.team]);
        const state = file.draft_state?.[id]?.value ?? {};
        // Different, and by their doing: a pick changed since the first start, or the clock moved.
        const clock = Object.values(published.draft_state ?? {}).find(d => d?.value)?.value?.currentPick;
        const touched = Object.values(file.players ?? {}).some(p => playerFields.fat(p).draftYear === year && changed(p));
        if (same(key(mine), key(there)) || (!touched && state.currentPick === clock)) return;
        out[seasons[id] ?? id] = {
            on: true,
            draftedPlayers: mine.map(p => ({
                playerId: p.id, name: p.name, position: p.position ?? '', school: p.school ?? '',
                pickNumber: p.isUdfa ? 'UDFA' : p.draftPick, team: p.team ?? '', draftedByUs: false, drafted: true,
            })),
            ourPicksLeft: state.ourPicksLeft ?? [],
            currentPick: state.currentPick ?? 1,
        };
    });
    return out;
}
