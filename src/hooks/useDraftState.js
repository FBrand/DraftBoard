import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { openProspects } from '../data/prospectStore';
import { openBoardEntries } from '../data/boardEntries';
// The one derivation of "who is in this class", shared with the scouting pool.
// I wrote a second copy of this in boardEntries before noticing it existed.
import { castFromEntries as poolFromEntries } from '../data/boardPool';
import { readStage, removeStage, openStages } from '../data/stageStore';
import { openDepthCharts } from '../data/depthChartStore';
import { readDraft, writeDraft, hasDraft, openDraft, iAmLead, DRAFT_STATE } from '../data/draftStore';
import { repository } from '../data/repository';
import { readOwnDraft, writeOwnDraft } from '../data/ownDraft';
import { canEdit } from '../utils/permissions';
import { PLAYERS } from '../utils/playerRegistry';
import { reconcileDraft } from '../utils/draftReconcile';
import { openSetup } from '../utils/seasonInit';
import { viewedSeason } from '../utils/seasons';
import { getColumnOrder } from '../utils/appSettings';
import { rememberPref } from '../utils/prefs';

import { openBoards, boardBySlug } from '../utils/boardRegistry';
import { latestDraftPick, isUndraftedSigning, roundForPick, enteredElsewhen } from '../utils/draftPhase';
import * as moves from '../utils/draftMoves';
import { resolveAll, setFacts, setFactsMany, byId } from '../utils/playerRegistry';
import { getSessionTeam as sessionTeam, draftYear } from '../utils/appSettings';
import { ensureAllPlayers } from '../utils/seasonPlayers';
import { indexOfPlayer } from '../utils/nameMatcher';

/**
 * Records what the draft says about each player, and hands back WHO each pick
 * was about.
 *
 * It was already resolving every pick to a registry record in order to write
 * the facts, and then throwing the ids away — so a draft loaded from a file
 * produced picks that knew a name and nothing else. The board in this hook is
 * parsed straight from the rankings CSV and carries no ids of its own, unlike
 * the Scouting pool, so this is the only place the two are brought together.
 *
 * @returns {Array<string|null>} ids, positionally matching `drafted`
 */
function recordDraftFacts(drafted) {
    if (!drafted?.length) return [];

    // A pick that already knows who it is about does not need finding again.
    //
    // Resolving by name is the expensive half of a cold start, and this ran it
    // for EVERY pick on every boot — then threw the answer away for the ones
    // that already carried a playerId, two lines below, where `identified`
    // keeps `p.playerId` when it is there. The id is written down precisely so
    // the matching happens once; see playerRegistry's header, which says the
    // fuzzy match belongs at first resolution "and never again on the read
    // path". This is the read path.
    const ids = drafted.map(p => p.playerId ?? null);
    const unknown = [];
    ids.forEach((id, i) => { if (!id) unknown.push(i); });
    if (unknown.length) {
        const found = resolveAll(unknown.map(i => ({
            name: drafted[i].name, position: drafted[i].position, school: drafted[i].school,
        })), { create: false });
        unknown.forEach((at, j) => { ids[at] = found[j] ?? null; });
        const lost = unknown.filter(i => !ids[i]).map(i => drafted[i].name);
        if (lost.length) console.warn(`No player record for ${lost.length} pick(s): ${lost.join(', ')}`);
    }
    if (import.meta.env.DEV || globalThis.__DB_TRACE) {
        console.log(`[trace] recordDraftFacts: ${drafted.length} picks, ${unknown.length} needed resolving by name`);
    }

    // One write for the whole draft. Per player, this was 639 serialisations
    // of the entire players collection on every cold start.
    const updates = [];
    drafted.forEach((p, i) => {
        const id = ids[i];
        if (!id) return;

        if (isUndraftedSigning(p)) {
            updates.push({ id, patch: { isUdfa: true, draftYear: draftYear(), team: p.team || null } });
            return;
        }

        const pick = Number(p.pickNumber);
        if (!Number.isFinite(pick)) return;
        updates.push({
            id,
            patch: {
                isUdfa: false,
                draftYear: draftYear(),
                draftPick: pick,
                draftRound: roundForPick(pick),
                team: p.team || null,
            },
        });
    });
    setFactsMany(updates);
    return ids;
}
const DRAFT_STORAGE_KEY = 'nfl_draft_board_state';
const IS_LIVE_SYNC_KEY = 'nfl_draft_live_sync';

const chimeAudio = new Audio(`${import.meta.env.BASE_URL}nfl-draft-chime.mp3`);
chimeAudio.volume = 0.4;

const chopAudio = new Audio(`${import.meta.env.BASE_URL}chiefs_tomahawk_chop.mp3`);
chopAudio.volume = 0.6;

/** A stored draft as the state; what it does not say stays as it was. */
const fromSaved = (saved, held = moves.NEW_DRAFT) => ({
    drafted: Array.isArray(saved.draftedPlayers) ? saved.draftedPlayers : [],
    ourPicksLeft: Array.isArray(saved.ourPicksLeft) ? saved.ourPicksLeft : held.ourPicksLeft,
    currentPick: typeof saved.currentPick === 'number' ? saved.currentPick : held.currentPick,
    remotePicks: Array.isArray(saved.remotePicks) ? saved.remotePicks : held.remotePicks,
});

const NOT_KEPT = { message: 'Your own draft cannot be saved: this browser\'s storage is full.' };

export const useDraftState = () => {
    // Who is on the board, resolved against the registry once at load, and the
    // draft itself (utils/draftMoves). Which of them are taken is read off the
    // two, never stored beside them.
    const [pool, setPool] = useState([]);
    const [draft, setDraft] = useState(moves.NEW_DRAFT);
    const { ourPicksLeft, currentPick, remotePicks } = draft;
    const { players, draftedPlayers } = useMemo(() => reconcileDraft(pool, draft.drafted), [pool, draft.drafted]);
    const yourPicks = useMemo(() => draftedPlayers.filter(p => p.draftedByUs), [draftedPlayers]);
    const [history, setHistory] = useState(null);
    // Why the last pick was refused, for whoever shows messages.
    const [refusal, setRefusal] = useState(null);
    const [loading, setLoading] = useState(true);
    const [isLiveSync, setIsLiveSync] = useState(() => {
        return localStorage.getItem(IS_LIVE_SYNC_KEY) === 'true';
    });
    const [canLiveSync, setCanLiveSync] = useState(false);

    /**
     * Whether a pick belongs to the live draft or only to this machine.
     *
     * Asked at the moment of the write rather than captured, because the lead
     * can be claimed or released while the app is running — and a captured
     * answer is what kept an expert writing to the wrong place for a session.
     *
     * Declared HERE, above every callback that lists it as a dependency. It was
     * below them, and a `const` named in a dependency array that evaluates
     * earlier in the component body is a temporal dead zone: the hook threw on
     * its first render and the app displayed nothing at all. 750 unit tests
     * passed throughout, because none of them render a component.
     */
    const privatePick = useCallback(() => ({ mine: !iAmLead(seasonId()) }), []);

    const triggerChime = useCallback(() => {
        const params = new URLSearchParams(window.location.search);
        if (params.has('chime') && params.get('chime') !== 'false') {
            chimeAudio.currentTime = 0; // Rewind in case it's currently sweeping
            chimeAudio.play().catch(e => console.warn("Chime auto-play blocked by browser.", e));
        }
    }, []);

    const triggerChop = useCallback(() => {
        const params = new URLSearchParams(window.location.search);
        if (params.has('chime') && params.get('chime') !== 'false') {
            chopAudio.currentTime = 0;
            chopAudio.play().catch(e => console.warn("Chop auto-play blocked by browser.", e));
        }
    }, []);

    // Play Chop when our turn comes up (with 5s delay)
    useEffect(() => {
        if (!loading && ourPicksLeft.includes(currentPick)) {
            const timer = setTimeout(() => {
                triggerChop();
            }, 5000);
            return () => clearTimeout(timer);
        }
    }, [currentPick, ourPicksLeft, loading, triggerChop]);

    // Check if live sync module is available AND enabled via query param
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const syncEnabled = params.get('sync') === 'true';

        const checkAvailability = async () => {
            if (import.meta.env.VITE_ENABLE_SYNC) {
                const modules = import.meta.glob('../services/ESPNProvider.js');
                const hasModule = Object.keys(modules).length > 0;

                if (hasModule && syncEnabled) {
                    setCanLiveSync(true);
                } else {
                    setCanLiveSync(false);
                    setIsLiveSync(false);
                }
            } else {
                setCanLiveSync(false);
                setIsLiveSync(false);
            }
        };

        checkAvailability();
    }, []);

    // The season this page was loaded with. It stays that season until a
    // reload, whatever anybody does to the show meanwhile: the picks held here
    // are its picks.
    const loadedSeason = useRef(null);
    const seasonId = useCallback(() => loadedSeason.current?.id ?? null, []);
    const seasonYear = () => loadedSeason.current?.year ?? draftYear();

    // Set by this person's own actions, and only then is the draft written. A
    // page that saved what it had loaded or been sent kept a private copy that
    // hid everything the lead did afterwards.
    // Which render was on screen when they acted: a save still pending for that
    // one, or an earlier one, holds the draft from before and must not take the
    // action for its own. It did, wrote the old draft and lost the pick.
    const acted = useRef(null);
    const renders = useRef(0);
    renders.current += 1;
    const render = renders.current;

    // What the feed has already been applied, so a later poll does not undo an edit.
    const feedHeld = useRef(new Set());
    const feedOurs = useRef(null);

    // Working on your own draft rather than following the lead's (SPEC §6).
    const [alone, setAlone] = useState(false);

    // What could not be read must not be written over: saving an empty draft
    // clears the picks of everybody it does not list.
    const unreadable = useRef(false);
    const unread = useCallback((error) => {
        console.error('Could not read the draft:', error);
        unreadable.current = true;
        setRefusal({ message: 'The draft could not be read, so it cannot be changed. Reload to try again.' });
    }, []);

    // A season you are only looking at is a record. The lead's draft is shared,
    // so it also closes when the season viewers see has moved past it. Somebody
    // following has nothing of his own to change.
    const editable = useCallback(() => !unreadable.current && canEdit({ kind: 'stage', shared: iAmLead(seasonId()) })
        && (!repository.isLive() || iAmLead(seasonId()) || alone), [seasonId, alone]);

    /** Makes a move of this person's own: only those are written. */
    const act = useCallback((next) => {
        acted.current = renders.current;
        setDraft(next);
    }, []);

    const saveHistory = useCallback(() => setHistory(draft), [draft]);

    // Initial load
    useEffect(() => {
        const loadInitialData = async () => {
            try {
                const params = new URLSearchParams(window.location.search);
                // The season has to be known before anything filed under it can
                // be addressed, and openBoards is what loads the seasons.
                await Promise.all([openBoards(), openDraft()]);
                loadedSeason.current = viewedSeason();
                const season = seasonId();
                await Promise.all([openStages(season), openProspects(season), openDepthCharts(season), openSetup(season)]);
                const board = boardBySlug(params.get('board'));
                await openBoardEntries(board?.id ? [board.id] : []);
                // Who is in the pool, by id, from the board's own entries.
                const parsedPlayers = poolFromEntries(board?.id);

                // Picks as documents — see data/draftStore.js. The blob is the
                // older shape: read once, written out as picks, and dropped.
                const sid = seasonId();
                const own = repository.isLive() && !iAmLead(sid) ? readOwnDraft(sid) : null;
                setAlone(!!own?.on);
                let savedState = own?.on ? own : (hasDraft(sid) ? readDraft(sid) : null);
                if (!savedState) {
                    const blob = readStage(DRAFT_STORAGE_KEY, sid);
                    if (blob) {
                        writeDraft(sid, blob);
                        removeStage(DRAFT_STORAGE_KEY, sid);
                        savedState = blob;
                    }
                }

                setPool(parsedPlayers);
                if (savedState) {
                    const saved = Array.isArray(savedState.draftedPlayers) ? savedState.draftedPlayers : [];
                    const enriched = reconcileDraft(parsedPlayers, saved).draftedPlayers;

                    // A draft loaded from file never passed through draftPlayer,
                    // so nothing had recorded what it says about these players.
                    // Resolving them also gives each pick the id it is ABOUT, so
                    // this runs before the state is set. Only a local store can
                    // hold picks that are not yet on their players; a shared one
                    // derives them from there.
                    const ids = repository.isLive() ? enriched.map(p => p.playerId ?? null) : recordDraftFacts(enriched);

                    setDraft({
                        drafted: enriched.map((p, i) => (p.playerId ? p : { ...p, playerId: ids[i] ?? null })),
                        ourPicksLeft: Array.isArray(savedState.ourPicksLeft) ? savedState.ourPicksLeft : [],
                        currentPick: typeof savedState.currentPick === 'number' ? savedState.currentPick : 1,
                        remotePicks: Array.isArray(savedState.remotePicks) ? savedState.remotePicks : [],
                    });
                }
            } catch (error) {
                unread(error);
            } finally {
                setLoading(false);
            }
        };

        loadInitialData();
    }, []);

    // Live sync — an expert's pick reaches every open board within about a
    // second, the same way ScoutingView already follows a board's entries.
    // `players` is what changes on a pick (draftStore.js: a pick is recorded ON
    // THE PLAYER); `draft_state` holds whose turn it is. A pick that arrives
    // carries its player's record, so there is nothing to resolve.
    useEffect(() => {
        if (loading || !repository.isLive() || alone) return undefined;
        const sid = seasonId();

        const adopt = () => {
            const saved = hasDraft(sid) ? readDraft(sid) : null;
            if (!saved) return;
            // The clock is the snapshot's own, never re-derived from the highest
            // pick seen: that would reset whose turn it is on every update.
            setDraft(held => fromSaved(saved, held));
        };

        const stopPlayers = repository.follow(PLAYERS, adopt);
        const stopDraft = repository.follow(DRAFT_STATE, adopt);
        return () => { stopPlayers(); stopDraft(); };
    }, [loading, seasonId, alone]);

    // Persist State
    useEffect(() => {
        if (!loading && acted.current !== null && render > acted.current) {
            acted.current = null;
            const state = { draftedPlayers, ourPicksLeft, currentPick, remotePicks };
            if (!alone) writeDraft(seasonId(), state);
            else if (!writeOwnDraft(seasonId(), { ...state, on: true })) setRefusal(NOT_KEPT);
        }
    }, [draftedPlayers, ourPicksLeft, currentPick, remotePicks, loading, seasonId, alone]);

    // Persist Live Sync setting
    useEffect(() => {
        rememberPref(IS_LIVE_SYNC_KEY, isLiveSync);
    }, [isLiveSync]);

    /** Whether a pick is already recorded for him, whatever the card says. */
    const alreadyTaken = useCallback(player => moves.isTaken(draftedPlayers, player.id), [draftedPlayers]);

    // Every card and form hands over a player with an id. One without is an
    // entry from before ids, and a pick must not be stored on a name.
    const idOf = useCallback((player) => {
        if (!player.id) setRefusal({ message: `${player.name} has no player record. Add them in Scouting first.` });
        return player.id ?? null;
    }, []);

    const tooLate = useCallback((playerId) => {
        const him = playerId ? byId(playerId) : null;
        const year = loadedSeason.current?.year ?? draftYear();
        if (!enteredElsewhen(him, year)) return false;
        setRefusal({ message: `${him.name} entered the league in ${him.draftYear}, so he cannot be picked in ${year}.` });
        return true;
    }, []);

    const draftPlayer = useCallback((player) => {
        if (player.drafted || !editable()) return;
        const playerId = idOf(player);
        if (!playerId || alreadyTaken({ id: playerId }) || tooLate(playerId)) return;
        // A pick is undone by its number, so nothing older is left to restore.
        setHistory(null);

        const { state, pick } = moves.makePick(draft, player, playerId, sessionTeam());

        // A pick is a fact about the player, not an opinion, so it goes on his
        // record rather than only into this session's draft state. The round
        // comes from the stated boundaries (constants.DRAFT_ROUND_ENDS), not
        // from dividing the pick number, which compensatory picks break.
        //
        // Before the state below: the record's change is heard at once by the
        // live follower, which would set the clock as the store still has it.
        if (!alone) {
            // Marked when this is not the live draft — see draftStore.iAmLead.
            // The players collection is shared, and only the caller knows which
            // kind of write this is.
            setFacts(playerId, {
                isUdfa: false,
                draftYear: seasonYear(),
                draftPick: pick.pickNumber,
                draftRound: roundForPick(pick.pickNumber),
                team: pick.team,
            }, privatePick());
        }

        act(state);
        triggerChime();
    }, [draft, act, triggerChime, privatePick, alreadyTaken, editable, tooLate, idOf, alone]);

    /** The same pick, a different player. The number, club and whose pick it was stay. */
    const swapPick = useCallback((pickNumber, player) => {
        if (!moves.pickAt(draftedPlayers, pickNumber) || !editable()) return;
        const playerId = idOf(player);
        if (!playerId || alreadyTaken({ id: playerId }) || tooLate(playerId)) return;
        saveHistory();
        act(moves.swapPick(draft, pickNumber, players[indexOfPlayer(player, players)] ?? player, playerId));
    }, [draft, draftedPlayers, players, act, saveHistory, alreadyTaken, editable, tooLate, idOf]);

    /**
     * Signs an undrafted free agent. Deliberately NOT draftPlayer: that takes
     * the pick on the clock and advances the draft. One signing from a card or
     * the form, or all of a file at once: numbered one after another, which
     * separate calls on the same render cannot be.
     */
    const signUndrafted = useCallback((input) => {
        if (!editable()) return;
        const wanted = [];
        [input].flat().forEach(player => {
            if (player.drafted) return;
            const playerId = idOf(player);
            if (!playerId || alreadyTaken({ id: playerId }) || wanted.some(w => w.playerId === playerId)) return;
            if (tooLate(playerId)) return;
            wanted.push({ ...player, playerId });
        });
        if (!wanted.length) return;

        saveHistory();
        const { state, signed } = moves.sign(draft, wanted, sessionTeam());

        // Going undrafted is just as much a league-entry fact as being picked,
        // and only the live draft's signings belong to everybody. Before the
        // state, as in draftPlayer.
        if (!alone) {
            setFactsMany(signed.map(s => ({
                id: s.playerId,
                patch: { isUdfa: true, draftYear: seasonYear(), draftPick: null, draftRound: null, team: s.team },
            })), privatePick());
        }
        act(state);
    }, [draft, act, saveHistory, privatePick, alreadyTaken, editable, tooLate, idOf, alone]);

    const undoAction = useCallback(() => {
        if (!history || !editable()) return;
        // The draft order a feed reported is not something an undo takes back.
        act(held => ({ ...history, remotePicks: held.remotePicks }));
        setHistory(null);
    }, [history, act, editable]);

    /** The draft screen's undo: the last edit, else the latest pick, however often. */
    const undoDraft = useCallback(() => {
        if (!editable()) return;
        if (history) { undoAction(); return; }
        if (latestDraftPick(draft.drafted)) act(moves.undoLatest(draft));
    }, [history, undoAction, draft, act, editable]);

    const updateOurPicks = useCallback((newPicks) => {
        if (!editable()) return;
        saveHistory();
        act(held => ({ ...held, ourPicksLeft: newPicks }));
    }, [act, saveHistory, editable]);

    // Clears the draft only, in place: no reload, because this happens on air.
    const resetDraft = useCallback(() => {
        if (!editable()) return;
        setHistory(null);
        if (!alone) removeStage(DRAFT_STORAGE_KEY, seasonId());
        act(moves.reset(draft));
    }, [draft, act, seasonId, editable, alone]);

    /**
     * Switches between your own draft and the lead's. Yours is kept as you left
     * it; `fresh` replaces it with what is on screen, as a first one starts.
     */
    const setIndependent = useCallback((on, { fresh = false } = {}) => {
        const sid = seasonId();
        const own = (fresh ? null : readOwnDraft(sid)) ?? { draftedPlayers, ourPicksLeft, currentPick, remotePicks };
        // Kept first: a reload has to find the draft left here.
        if (!writeOwnDraft(sid, { ...own, on })) { setRefusal(NOT_KEPT); return; }
        const shown = on ? own : (hasDraft(sid) ? readDraft(sid) : null);
        // Changing which draft is shown is not a move to save.
        acted.current = null;
        // What the feed filled, it filled in the other draft.
        feedHeld.current = new Set();
        feedOurs.current = null;
        setHistory(null);
        setAlone(on);
        setDraft(shown ? fromSaved(shown) : moves.NEW_DRAFT);
    }, [draftedPlayers, ourPicksLeft, currentPick, remotePicks, seasonId]);

    // Every row carries the id its review settled (utils/picksImport).
    const importDraftState = useCallback(async (imported) => {
        if (!editable()) return;
        await ensureAllPlayers();
        saveHistory();
        const year = loadedSeason.current?.year ?? draftYear();
        // Rows naming somebody already in the league are left out, and said so.
        const out = [];
        const allowed = imported.draftedPlayers.filter(p => {
            const him = byId(p.playerId);
            if (!enteredElsewhen(him, year)) return true;
            out.push(`${him.name} (${him.draftYear})`);
            return false;
        });
        const more = out.length > 5 ? ` and ${out.length - 5} more` : '';
        if (out.length) setRefusal({ message: `Left out, already in the league: ${out.slice(0, 5).join(', ')}${more}.` });

        act(held => moves.importPicks(held, { ...imported, draftedPlayers: allowed }, pool, sessionTeam()));
    }, [act, saveHistory, pool, editable]);

    const feedFailed = useRef(false);

    // Live Sync Polling
    useEffect(() => {
        if (!isLiveSync) {
            feedHeld.current = new Set();
            feedOurs.current = null;
            feedFailed.current = false;
        }
        if (!isLiveSync || loading) return;

        let provider = null;
        let stale = false;
        const poll = async () => {
            if (!import.meta.env.VITE_ENABLE_SYNC) return;

            // Safe discovery via import.meta.glob — prevents Vite analysis errors if folder missing
            if (!provider) {
                const modules = import.meta.glob('../services/ESPNProvider.js');
                const modulePath = '../services/ESPNProvider.js';

                if (modules[modulePath]) {
                    try {
                        const mod = await modules[modulePath]();
                        provider = new mod.ESPNProvider();
                    } catch (err) {
                        console.warn('Live sync unavailable: discovery failed', err);
                        return;
                    }
                } else {
                    console.warn('Live sync unavailable: provider module not found');
                    return;
                }
            }
            let picks;
            try {
                picks = await provider.fetchDraftData();
                if (stale) return;
                feedFailed.current = false;
            } catch (err) {
                if (stale) return;
                console.warn('Live sync poll failed', err);
                if (!feedFailed.current) setRefusal({ message: 'Live Sync could not read the picks. It keeps trying.' });
                feedFailed.current = true;
                return;
            }
            if (picks.length === 0 || !editable()) return;

            // Following a feed is something this person switched on.
            // The effect runs again when the picks change, never for what the
            // feed only repeats, or each answer would ask for the next.
            const applied = moves.applyFeed({ drafted: draft.drafted, ourPicksLeft, currentPick }, picks, {
                board: players, held: feedHeld.current, before: feedOurs.current, team: sessionTeam(),
            });
            feedHeld.current = applied.held;
            feedOurs.current = applied.fed;
            act(applied.state);
            if (applied.state.currentPick > currentPick) triggerChime();
        };

        poll();
        const interval = setInterval(poll, 30000);
        return () => { stale = true; clearInterval(interval); };
    }, [isLiveSync, loading, draft.drafted, ourPicksLeft, currentPick, players, act, triggerChime, editable]);

    return {
        players: players || [],
        ourPicksLeft: ourPicksLeft || [],
        draftedPlayers: draftedPlayers || [],
        yourPicks: yourPicks || [],
        currentPick,
        remotePicks: remotePicks || [],
        loading,
        // The season what is above belongs to.
        loadedSeasonId: seasonId(),
        draftEditable: !loading && editable(),
        draftRefusal: refusal,
        independent: alone,
        // Watching the lead's draft, with nothing of one's own to change.
        following: !loading && !alone && repository.isLive() && !iAmLead(seasonId())
            && canEdit({ kind: 'stage' }),
        setIndependent,
        isLiveSync,
        canLiveSync,
        columnOrder: getColumnOrder(),
        toggleLiveSync: () => setIsLiveSync(prev => !prev),
        draftPlayer,
        swapPick,
        signUndrafted,
        undoAction,
        undoDraft,
        updateOurPicks,
        resetDraft,
        importDraftState
    };
};

export default useDraftState;
