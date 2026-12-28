/**
 * Putting one's own work of a season back, a stage at a time. Official work, the
 * shared boards, the live draft and other people's work are never touched.
 */
import { repository } from '../data/repository';
import { openDepthCharts, hasOwnChart, removeChart, myScope, rowsPath, bandsPath } from '../data/depthChartStore';
import { openOwnDraft, ownDraftRead, readOwnDraft, writeOwnDraft } from '../data/ownDraft';
import * as rosterState from './rosterState';
import { resetPicks, resetSignings } from './draftMoves';
import { isDraftPick, isUndraftedSigning } from './draftPhase';
import { openBoards, listBoards, isOwnBoard, deleteBoard, createBoard } from './boardRegistry';
import { serverThere } from './records';
import { authorById } from './people';
import { backupFile } from './backupFile';
import { sessionFilename } from './appSession';
import { canBackUp, noteBackup, NO_BACKUP } from './backup';
import { downloadText } from './download';

const FA = 'fa_state_v1';
const ROSTER = 'rosterState';

/** In the order the season's window lists them; `ticked` is how it opens. */
export const STAGES = [
    { id: 'fa', label: 'Free agency', does: 'back to official', ticked: true },
    { id: 'roster', label: 'Roster', does: 'empty', ticked: true },
    { id: 'draft', label: 'Draft', does: 'empty' },
    { id: 'udfa', label: 'UDFA signings', does: 'empty' },
    { id: 'scouting', label: 'Scouting', does: 'your boards replaced by one empty board' },
];

/** A roster with nobody on it. The position rows stay: without them there is nowhere to put anyone. */
export const emptiedRoster = state => ({
    ...state,
    depthChart: Object.fromEntries(Object.keys(state.depthChart).map(id => [id, []])),
    reserve: [],
    cuts: [],
});

function ownDraft(seasonId) {
    const own = readOwnDraft(seasonId);
    return own && {
        on: own.on, drafted: own.draftedPlayers ?? [], ourPicksLeft: own.ourPicksLeft ?? [], currentPick: own.currentPick ?? 1,
    };
}

const saveDraft = (seasonId, { on, drafted, ourPicksLeft, currentPick }) => writeOwnDraft(seasonId,
    { on, draftedPlayers: drafted, ourPicksLeft, currentPick });

const ownBoards = seasonId => listBoards(seasonId, { all: true }).filter(isOwnBoard);

const open = seasonId => Promise.all([openBoards(), openDepthCharts(seasonId), openOwnDraft(seasonId)]);

/** Which stages hold something of this person's own to reset. */
export async function resettable(seasonId) {
    await open(seasonId);
    const drafted = ownDraft(seasonId)?.drafted ?? [];
    return {
        fa: hasOwnChart(FA, seasonId),
        roster: hasOwnChart(ROSTER, seasonId),
        draft: drafted.some(isDraftPick),
        udfa: drafted.some(isUndraftedSigning),
        scouting: ownBoards(seasonId).length > 0,
    };
}

const RESET = {
    // Who may see it stays as it was for the next one.
    fa: seasonId => removeChart(FA, seasonId, myScope(), { keepVisibility: true }),
    roster: () => {
        const state = rosterState.loadState();
        if (state) rosterState.saveState(emptiedRoster(state));
    },
    draft: seasonId => saveDraft(seasonId, resetPicks(ownDraft(seasonId))),
    udfa: seasonId => saveDraft(seasonId, resetSignings(ownDraft(seasonId))),
    // The empty one first: should something fail, there is a board too many, not none.
    scouting: async (seasonId) => {
        const mine = ownBoards(seasonId);
        const name = repository.isExpert() ? authorById(repository.identity())?.name : null;
        await createBoard({ label: name || 'My board', authorId: repository.identity(), visibility: mine[0].visibility });
        for (const { id } of mine) await deleteBoard(id);
    },
};

/**
 * Resets the stages named, of the season worked in. With the database answering or
 * not at all; a stage that holds nothing of one's own is left alone.
 *
 * @returns {Promise<{done: string[], failed: {stage: string, why: string}[]}>} one
 *   stage failing does not stop the others, and what was done is said
 */
export async function resetStages(seasonId, stages) {
    await serverThere();
    await open(seasonId);
    // What is there now, not what this page last saw.
    const paths = [FA, ROSTER].flatMap(stage => [rowsPath(stage, seasonId), bandsPath(stage, seasonId)]);
    await Promise.all(paths.map(path => repository.reread(path)));
    if (paths.some(path => repository.loadFailed(path)) || !ownDraftRead()) {
        throw new Error('Your work could not be read. Nothing was changed.');
    }
    const have = await resettable(seasonId);
    const done = [], failed = [];
    for (const stage of stages.filter(s => have[s])) {
        try {
            await RESET[stage](seasonId);
            done.push(stage);
        } catch (err) {
            // A single write's "nothing was changed" is not true of a stage of several.
            failed.push({ stage, why: err.message.replace(/ ?Nothing was changed\.$/, '') });
        }
    }
    return { done, failed };
}

/** A reset of what a screen holds itself: only with the database answering. */
export async function resetShown(act) {
    await serverThere();
    act();
}

const counted = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const signings = drafted => drafted.filter(isUndraftedSigning).length;

/** What resetting the draft takes, and what it leaves. */
export function draftQuestion(drafted) {
    const signed = signings(drafted);
    const stay = signed
        ? ` ${counted(signed, 'undrafted signing')} stay${signed === 1 ? 's' : ''}: "Reset UDFA Signings…" on the UDFA tab clears them.` : '';
    return `This clears ${counted(drafted.filter(isDraftPick).length, 'pick')}.${stay}`;
}

export const signingsQuestion = drafted => `This clears ${counted(signings(drafted), 'undrafted signing')}.`;

/** Downloads a backup; throws where it would not be whole, so that nothing is reset without one. */
export async function backUpFirst() {
    if (!canBackUp()) throw new Error(NO_BACKUP);
    const text = await backupFile();
    downloadText(sessionFilename(), text, 'application/json');
    noteBackup();
    const { missing } = JSON.parse(text);
    if (missing.length) throw new Error(`The backup is not complete (${missing.slice(0, 3).join(', ')}), so nothing was reset.`);
}
