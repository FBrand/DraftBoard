/**
 * Every published document this person may read, for a backup file: what the
 * store says, an expert's unsent edits included. What a person keeps over it is
 * not mixed in: the file holds that apart, and a copy here would come back after
 * they had removed it.
 *
 * The database is asked only for what is not here already: what the page holds
 * comes first, then the copy saved by an earlier call. A collection that could
 * not be read and is nowhere here is named, so that a file never passes for
 * complete. One the person may not read is not part of their data.
 */
import { repository } from './repository';
import { entriesPath } from './boardEntries';
import { accessPath, askAccess, bandsPath, rowsPath } from './depthChartStore';
import { stagesPath } from './stageStore';
import { hiddenPath } from './prospectStore';
import { setupPath } from './setupStore';
import { remarksPath } from '../utils/evaluations';
import { ensureAllPlayers } from '../utils/seasonPlayers';
import { askBoards } from '../utils/boardRegistry';

const STAGES = ['rosterState', 'fa_state_v1'];
const TOP = ['settings', 'seasons', 'authors', 'author_names', 'maintainers', 'draft_state'];
// Who was invited, which only an expert may read.
const EXPERTS = ['email2author', 'admins'];
const AT_ONCE = 40;

/** As the store holds it now: nothing saved, and what the page has held for a while read again. */
export async function readLive(paths = repository.collections()) {
    await Promise.all(paths.filter(path => repository.hasRead(path))
        .map(path => repository.reread(path, { quiet: true }).catch(() => {})));
    return readEverything();
}

/**
 * @param {object} [earlier]  from an earlier call: `copy`, every collection it
 *   read, empty ones too, and `at`, when each was read
 */
export async function readEverything({ saved = {}, at = {} } = {}) {
    const data = {}, copy = {}, dates = {}, missing = [];
    // A board says when its entries last changed: a copy older than that is not them.
    const outdated = (path, when) => {
        const board = /^boards\/([^/]+)\/entries$/.exec(path)?.[1];
        return !!board && (data.boards?.[board]?.u ?? 0) > (when ?? 0);
    };
    const read = async (path) => {
        const kept = Object.hasOwn(saved, path);
        if (!repository.hasRead(path)) {
            if (!kept || outdated(path, at[path])) await repository.ready(path, { quiet: true }).catch(() => {});
        } else if (outdated(path, repository.readAt(path))) {
            // Loaded and not followed: the page's own is as old as the copy could be.
            await repository.reread(path, { quiet: true }).catch(() => {});
        }
        const denied = repository.loadFailed(path) && repository.adapter.readError?.(path)?.code === 'permission-denied';
        // What the rules keep from this person is not part of their data. A test names each.
        if (denied && globalThis.__DB_TRACE) console.log(`[trace] refused ${path}`);
        const failed = repository.loadFailed(path) && !denied;
        if (repository.hasRead(path) && !failed) {
            copy[path] = repository.published(path);
            dates[path] = repository.readAt(path) ?? Date.now();
        } else if (kept) {
            copy[path] = saved[path];
            dates[path] = at[path];
        } else if (failed) missing.push(path);
        const docs = copy[path] ?? repository.published(path);
        if (Object.keys(docs).length) data[path] = docs;
        // What this person sees, their own included, says what else there is to read.
        return { ...docs, ...repository.docs(path) };
    };
    const readAll = async (paths) => {
        for (let i = 0; i < paths.length; i += AT_ONCE) await Promise.all(paths.slice(i, i + AT_ONCE).map(read));
    };

    const me = repository.identity();
    await readAll([...TOP, ...(repository.isExpert() ? EXPERTS : [])]);
    // Its queries name the removed experts: after the people.
    askBoards();
    await read('boards');
    // Loaded for one season until somebody asks for the rest: asked for only where
    // no copy has them all, and what the page holds is newer than the copy.
    if (!saved.players) await ensureAllPlayers().catch(() => missing.push('players'));
    const loaded = await read('players');
    if (saved.players) {
        copy.players = { ...saved.players, ...(repository.hasRead('players') ? repository.published('players') : {}) };
        data.players = copy.players;
    }
    const players = Object.keys({ ...copy.players, ...loaded });

    for (const season of Object.keys(data.seasons ?? {})) {
        askAccess(season);
        const access = await read(accessPath(season));
        const scopes = new Set(['official', me, ...(repository.isExpert() ? Object.keys(data.authors ?? {}) : [])]);
        STAGES.forEach(stage => Object.keys(access).filter(id => id.startsWith(`${stage}_`))
            .forEach(id => scopes.add(id.slice(stage.length + 1))));
        scopes.delete(null);
        await readAll([
            stagesPath(season), setupPath(season), hiddenPath(season),
            ...STAGES.flatMap(stage => [...scopes].flatMap(scope => [rowsPath(stage, season, scope), bandsPath(stage, season, scope)])),
        ]);
    }
    await readAll(Object.keys(data.boards ?? {}).map(entriesPath));
    await readAll(players.map(remarksPath));
    // Players short of the rest are not saved as if they were all.
    if (missing.includes('players')) delete copy.players;
    return { data, copy, at: dates, missing: [...new Set(missing)] };
}
