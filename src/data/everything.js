/**
 * Every published document this person may read, for a backup file: what the
 * store says, an expert's unsent edits included. What a person keeps over it is
 * not mixed in: the file holds that apart, and a copy here would come back after
 * they had removed it.
 *
 * A collection that could not be read is named, so that a file never passes for
 * complete. One the person may not read is not part of their data.
 */
import { repository } from './repository';
import { entriesPath } from './boardEntries';
import { accessPath, bandsPath, rowsPath } from './depthChartStore';
import { stagesPath } from './stageStore';
import { hiddenPath } from './prospectStore';
import { setupPath } from '../utils/seasonInit';
import { remarksPath } from '../utils/evaluations';
import { ensureAllPlayers } from '../utils/seasonPlayers';

const STAGES = ['rosterState', 'fa_state_v1'];
const TOP = ['settings', 'seasons', 'authors', 'author_names', 'maintainers', 'draft_state', 'boards'];
// Who was invited, which only an expert may read.
const EXPERTS = ['email2author', 'admins'];
const AT_ONCE = 40;

export async function readEverything() {
    const data = {}, missing = [];
    const read = async (path) => {
        await repository.ready(path, { quiet: true }).catch(() => {});
        if (repository.loadFailed(path) && repository.adapter.readError?.(path)?.code !== 'permission-denied') {
            missing.push(path);
        }
        const docs = repository.published(path);
        if (Object.keys(docs).length) data[path] = docs;
        // What this person sees, their own included, says what else there is to read.
        return repository.docs(path) ?? {};
    };
    const readAll = async (paths) => {
        for (let i = 0; i < paths.length; i += AT_ONCE) await Promise.all(paths.slice(i, i + AT_ONCE).map(read));
    };

    const me = repository.identity();
    await readAll([...TOP, ...(repository.isExpert() ? EXPERTS : [])]);
    // Loaded for one season until somebody asks for the rest.
    await ensureAllPlayers().catch(() => missing.push('players'));
    const players = Object.keys(await read('players'));

    for (const season of Object.keys(data.seasons ?? {})) {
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
    return { data, missing: [...new Set(missing)] };
}
