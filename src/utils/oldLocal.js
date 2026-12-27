/**
 * A file of the old local app, which held its whole data under its own ids,
 * turned into what differs from the published data: that is this person's work.
 *
 * An id from there says nothing here: seasons are told by their year, boards by
 * season and slug, players by the one matcher, a perfect match only. What concerns
 * anybody it cannot decide is left out and named. Its one chart per stage and
 * season becomes their own.
 *
 * The old app filled itself with data older than what is published now: only
 * what it changed afterwards is theirs. It wrote each collection in one go, so
 * the filling is each one's first run of nearly equal stamps, where that run
 * starts when the season did; a collection rewritten later is all theirs.
 */
import { boardFields, entryFields, playerFields, seasonFields, slotFields } from '../data/fieldNames';
import { viewerLayer } from '../data/viewerLayer';
import { match } from './matchPlayer';
import { isSettingKey } from './appStorage';

const ENTRIES = /^boards\/([^/]+)\/entries$/;
const CHART = /^seasons\/([^/]+)\/charts\/([^/]+)\/(?:scopes\/[^/]+\/)?(rows|bands)$/;
const REMARKS = /^evaluations\/([^/]+)\/remarks$/;

/** Whether a version 1 file holds the old app's whole data, not somebody's own work. */
export const isOldLocal = data => Object.keys(data).some(k => k.startsWith('db_') && !/^db_own_.+_v1$/.test(k));

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sorted = value => (Array.isArray(value) ? value.map(sorted) : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(k => [k, sorted(value[k])])) : value);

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
 * @returns {{own: object, drafts: object, settings: object}}
 */
export function fromOldLocal(data, published, me) {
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
    const registry = Object.entries(published.players ?? {}).map(([id, doc]) => ({ ...playerFields.fat(doc), id }));
    const players = {}, unknown = {}, undecided = {}, left = new Set();
    Object.entries(file.players ?? {}).forEach(([id, doc]) => {
        const { id: _fileId, ...row } = playerFields.fat(doc);
        const { exactMatch, matches } = match(row, { players: registry });
        players[id] = exactMatch?.id ?? id;
        if (exactMatch) return;
        if (matches.length) undecided[id] = row.name;
        else unknown[id] = doc;
    });
    /** Whether any of these is somebody the file does not name for certain; they are noted. */
    const unsure = ids => ids.filter(id => undecided[id]).map(id => left.add(undecided[id])).length > 0;
    const player = id => players[id] ?? id;

    // Boards by season and slug.
    const boards = {}, voices = {}, isPublished = {};
    const theirs = Object.entries(published.boards ?? {});
    Object.entries(file.boards ?? {}).forEach(([id, doc]) => {
        const b = boardFields.fat(doc);
        const season = seasons[b.seasonId] ?? b.seasonId;
        const there = theirs.find(([, d]) => boardFields.fat(d).slug === b.slug && boardFields.fat(d).seasonId === season);
        boards[id] = there?.[0] ?? id;
        // A board they made has no file it was filled from: all of it is theirs, also once it is here.
        isPublished[id] = !!there && !!doc.f;
        voices[id] = there ? boardFields.fat(there[1]).authorId : null;
        if (!there) {
            voices[id] = me;
            put('boards', id, boardFields.lean({ ...b, seasonId: season, ownerId: me, authorId: me, madeHere: true }));
        }
    });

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
                if (isPublished[entries[1]] ? !changed(doc) : unknown[id] && entry.r == null && !entry.g) return;
                if (unsure([id])) return;
                if (!now) { put(at, player(id), doc); return; }
                const { [entryFields.map.updatedAt]: _then, ...stored } = now;
                const kept = viewerLayer.write(at, entry, stored);
                // A null is a field they cleared, which is a change too.
                if (Object.keys(kept).length) put(at, player(id), { ...kept, ...(when ? { [entryFields.map.updatedAt]: when } : {}) });
            });
        } else if (chart) {
            const [, season, stage, kind] = chart;
            if (unsure(Object.values(docs).flatMap(doc => (doc?.s ?? []).map?.(slot => slot?.[slotFields.map.playerId]) ?? []))) return;
            const here = seasons[season] ?? season;
            const moved = Object.fromEntries(Object.entries(docs).map(([id, doc]) => [id, Array.isArray(doc?.s)
                ? { ...doc, s: doc.s.map(slot => (slot?.[slotFields.map.playerId] ? { ...slot, [slotFields.map.playerId]: player(slot[slotFields.map.playerId]) } : slot)) }
                : doc]));
            const official = published[`seasons/${here}/charts/${stage}/scopes/official/${kind}`] ?? {};
            // Names and arrival are the registry's to say; who stands where is the chart.
            const placed = all => sorted(Object.fromEntries(Object.entries(all).filter(([id]) => id !== 'meta')
                .map(([id, doc]) => [id, (doc.s ?? []).map(s => (s ? [s[slotFields.map.playerId], s[slotFields.map.zone]] : null))])
                .filter(([, slots]) => slots.some(Boolean))));
            if (!same(placed(moved), placed(official))) {
                Object.entries(moved).forEach(([id, doc]) => put(`seasons/${here}/charts/${stage}/scopes/${me}/${kind}`, id, doc));
            }
        } else if (remarks) {
            if (unsure([remarks[1]])) return;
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

    const drafts = draftsOf(file, published, seasons, players, playerChanged);
    // A draft worked on alone was kept apart, and stands as it is.
    Object.entries(data).forEach(([key, value]) => {
        const season = /^own_draft_(.+)$/.exec(key)?.[1];
        if (!season) return;
        const draft = JSON.parse(value);
        if (unsure((draft.draftedPlayers ?? []).map(p => p.playerId))) return;
        drafts[seasons[season] ?? season] = {
            ...draft, draftedPlayers: (draft.draftedPlayers ?? []).map(p => ({ ...p, playerId: player(p.playerId) })),
        };
    });
    // A player nobody here knows comes along where they added him, or their work names him.
    const named = JSON.stringify([own, drafts]);
    Object.entries(unknown).forEach(([id, doc]) => { if (named.includes(id)) put('players', id, doc); });
    Object.entries(drafts).forEach(([season, draft]) => {
        if (unsure(draft.draftedPlayers.map(p => p.playerId))) delete drafts[season];
    });
    const note = unsureText([...left]);
    return { own, drafts, settings, unsure: note, taken: summary(own, drafts, note) };
}

/** Who was left out for want of a certain match, in words; null for nobody. */
function unsureText(left) {
    if (!left.length) return null;
    const names = `${left.slice(0, 10).join(', ')}${left.length > 10 ? ', …' : ''}`;
    return `Left out: what concerns ${left.length} player${left.length === 1 ? '' : 's'} the file does not name for certain (${names}), with any chart or draft holding them.`;
}

/** What was taken, in words, so that a person sees what is missing. */
function summary(own, drafts, unsure) {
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
    return `Taken: ${got || 'nothing you had changed'}. Not taken: corrections to player records.${unsure ? ` ${unsure}` : ''}`;
}

/** The picks the file holds where they are not the published ones: a draft of their own. */
function draftsOf(file, published, seasons, players, changed) {
    const out = {};
    Object.entries(file.seasons ?? {}).forEach(([id, doc]) => {
        const { year } = seasonFields.fat(doc);
        const picks = (all, idOf) => Object.entries(all ?? {}).map(([pid, p]) => ({ id: idOf(pid), ...playerFields.fat(p) }))
            .filter(p => p.draftYear === year && (p.draftPick != null || p.isUdfa))
            .sort((a, b) => (a.draftPick ?? Infinity) - (b.draftPick ?? Infinity));
        const mine = picks(file.players, pid => players[pid] ?? pid);
        const there = picks(published.players, pid => pid);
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
