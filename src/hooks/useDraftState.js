import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { openProspects } from '../data/prospectStore';
import { openBoardEntries } from '../data/boardEntries';
// The one derivation of "who is in this class", shared with the scouting pool.
// I wrote a second copy of this in boardEntries before noticing it existed.
import { castFromEntries as poolFromEntries } from '../data/boardPool';
import { readStage, removeStage, openStages } from '../data/stageStore';
import { openDepthCharts } from '../data/depthChartStore';
import { readDraft, writeDraft, hasDraft, openDraft, iAmLead, DRAFT_STATE, draftUnread } from '../data/draftStore';
import { repository } from '../data/repository';
import { readOwnDraft, writeOwnDraft, openOwnDraft, followOwnDraft, ownDraftRead } from '../data/ownDraft';
import { onAuthChange, whenSignInChecked } from '../utils/auth';
import { canEdit } from '../utils/permissions';
import { PLAYERS } from '../utils/playerRegistry';
import { reconcileDraft } from '../utils/draftReconcile';
import { openSetup } from '../utils/seasonInit';
import { viewedSeason } from '../utils/seasons';
import { getColumnOrder } from '../utils/appSettings';

import { openBoards, linkedBoard } from '../utils/boardRegistry';
import { latestDraftPick, roundForPick, enteredElsewhen, leaveOutEntered } from '../utils/draftPhase';
import * as moves from '../utils/draftMoves';
import { setFacts, setFactsMany, byId } from '../utils/playerRegistry';
import { getSessionTeam as sessionTeam, draftYear } from '../utils/appSettings';
import { ensureAllPlayers, ensureOwnPlayers } from '../utils/seasonPlayers';
import { indexOfPlayer } from '../utils/nameMatcher';

const DRAFT_STORAGE_KEY = 'nfl_draft_board_state';

const chimeAudio = new Audio(`${import.meta.env.BASE_URL}nfl-draft-chime.mp3`);
chimeAudio.volume = 0.4;

const chopAudio = new Audio(`${import.meta.env.BASE_URL}chiefs_tomahawk_chop.mp3`);
chopAudio.volume = 0.6;

/** A stored draft as the state; what it does not say stays as it was. */
const fromSaved = (saved, held = moves.NEW_DRAFT) => ({
    drafted: Array.isArray(saved.draftedPlayers) ? saved.draftedPlayers : [],
    ourPicksLeft: Array.isArray(saved.ourPicksLeft) ? saved.ourPicksLeft : held.ourPicksLeft,
    currentPick: typeof saved.currentPick === 'number' ? saved.currentPick : held.currentPick,
});


export const useDraftState = () => {
    // Who is on the board, resolved against the registry once at load, and the
    // draft itself (utils/draftMoves). Which of them are taken is read off the
    // two, never stored beside them.
    const [pool, setPool] = useState([]);
    const [draft, setDraft] = useState(moves.NEW_DRAFT);
    const { ourPicksLeft, currentPick } = draft;
    const [history, setHistory] = useState(null);
    // Why the last pick was refused, for whoever shows messages.
    const [refusal, setRefusal] = useState(null);
    const [loading, setLoading] = useState(true);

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

    // The season this page was loaded with. It stays that season until a
    // reload, whatever anybody does to the show meanwhile: the picks held here
    // are its picks.
    const loadedSeason = useRef(null);
    const seasonId = useCallback(() => loadedSeason.current?.id ?? null, []);
    const seasonYear = () => loadedSeason.current?.year ?? draftYear();

    // Asked on each render: the team is known only once the person is.
    const team = sessionTeam();
    const { players, draftedPlayers } = useMemo(() => reconcileDraft(pool, draft.drafted, team), [pool, draft.drafted, team]);
    const yourPicks = useMemo(() => draftedPlayers.filter(p => p.draftedByUs), [draftedPlayers]);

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

    // Working on your own draft rather than following the lead's (SPEC §6).
    const [alone, setAlone] = useState(false);

    // Who is there: undefined until the sign-in check has ended, then an expert's uid
    // or null. Nobody's own draft may be changed before, and an expert's not before
    // the database's is on screen: the browser may hold an old one.
    const [person, setPerson] = useState(() => (repository.canSignIn() ? undefined : null));
    const [readFor, setReadFor] = useState(null);
    const ownReady = person !== undefined && (!person || readFor === person);
    useEffect(() => {
        if (!repository.canSignIn()) return undefined;
        let stop = () => {};
        let left = false;
        whenSignInChecked().then(() => {
            if (!left) stop = onAuthChange(user => setPerson(user?.isAllowed ? user.id : null));
        });
        return () => { left = true; stop(); };
    }, []);

    // What could not be read must not be written over: saving an empty draft
    // clears the picks of everybody it does not list.
    // State, so that it opens in the same drawing that shows what was read.
    const [unreadable, setUnreadable] = useState(false);
    // Counted up to run the start again, where it could not read the draft.
    const [attempt, setAttempt] = useState(0);
    // Stays locked until the start has read everything.
    const restart = useCallback(() => { if (unreadable) setAttempt(n => n + 1); }, [unreadable]);
    const stuck = useCallback(() => unreadable, [unreadable]);
    /** The board's players again, after a read of them that failed. No draft is touched. */
    const refreshPool = useCallback(async () => {
        const board = linkedBoard(new URLSearchParams(window.location.search).get('board'));
        await openBoardEntries(board?.id ? [board.id] : []);
        setPool(poolFromEntries(board?.id));
    }, []);
    const unread = useCallback((error) => {
        console.error('Could not read the draft:', error);
        setUnreadable(true);
        setRefusal({ message: 'The draft could not be read, so it cannot be changed. Reload to try again.' });
    }, []);

    // A season you are only looking at is a record. The lead's draft is shared,
    // so it also closes when the season viewers see has moved past it. Somebody
    // following has nothing of his own to change.
    const editable = useCallback(() => !unreadable && canEdit({ kind: 'stage', shared: iAmLead(seasonId()) })
        && (iAmLead(seasonId()) || (alone && ownReady)), [unreadable, seasonId, alone, ownReady]);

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
                const blind = draftUnread();
                const season = seasonId();
                await Promise.all([openStages(season), openProspects(season), openDepthCharts(season), openSetup(season)]);
                await ensureOwnPlayers(season);
                const board = linkedBoard(params.get('board'));
                await openBoardEntries(board?.id ? [board.id] : []);
                // Who is in the pool, by id, from the board's own entries.
                const parsedPlayers = poolFromEntries(board?.id);

                // Picks as documents — see data/draftStore.js. The blob is the
                // older shape: read once, written out as picks, and dropped.
                const sid = seasonId();
                await openOwnDraft(sid);
                const own = !iAmLead(sid) ? readOwnDraft(sid) : null;
                // Nobody leads a season only this person has, and picks stored for
                // its year are another season's.
                const theirsAlone = !!loadedSeason.current?.madeHere;
                setAlone(theirsAlone || !!own?.on);
                let savedState = theirsAlone || own?.on ? own : (hasDraft(sid) ? readDraft(sid) : null);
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

                    setDraft({
                        drafted: enriched.map(p => ({ ...p, playerId: p.playerId ?? null })),
                        ourPicksLeft: Array.isArray(savedState.ourPicksLeft) ? savedState.ourPicksLeft : [],
                        currentPick: typeof savedState.currentPick === 'number' ? savedState.currentPick : 1,
                    });
                }
                // A read the database did not answer leaves no error, only a draft short of picks.
                // The season was taken early: its read may have failed then and come back since.
                // A season that differs for another reason, such as signing in meanwhile, is
                // App's to reload for: the open stages hold the one before.
                const now = viewedSeason();
                const wrong = !!now && loadedSeason.current?.id !== now.id && (blind || !loadedSeason.current);
                if (draftUnread()) unread(new Error('not everything could be read'));
                else if (wrong) {
                    setUnreadable(true);
                    setAttempt(n => n + 1);
                } else {
                    // No season at all, with everything read, is an empty project and no failure.
                    setUnreadable(false);
                    setRefusal(null);
                }
            } catch (error) {
                unread(error);
            } finally {
                setLoading(false);
            }
        };

        loadInitialData();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [attempt]);

    // Following the lead: a pick reaches every open board within about a
    // second, the same way ScoutingView already follows a board's entries.
    // `players` is what changes on a pick (draftStore.js: a pick is recorded ON
    // THE PLAYER); `draft_state` holds whose turn it is. A pick that arrives
    // carries its player's record, so there is nothing to resolve.
    useEffect(() => {
        if (loading || alone) return undefined;
        const sid = seasonId();

        const adopt = () => {
            const saved = hasDraft(sid) ? readDraft(sid) : null;
            // What was just done here is not written yet, and must not be taken back.
            if (!saved || acted.current !== null) return;
            // The clock is the snapshot's own, never re-derived from the highest
            // pick seen: that would reset whose turn it is on every update.
            setDraft(held => fromSaved(saved, held));
        };

        const stopPlayers = repository.follow(PLAYERS, adopt);
        const stopDraft = repository.follow(DRAFT_STATE, adopt);
        return () => { stopPlayers(); stopDraft(); };
        // The season is known only once the start has run: `attempt` follows it anew.
    }, [loading, seasonId, alone, attempt]);

    // An expert's own draft is the database's: read it once they are known.
    useEffect(() => {
        if (loading || !person) return undefined;
        const sid = seasonId();
        let left = false;
        openOwnDraft(sid).then(() => {
            if (left || !ownDraftRead()) return;
            // In one update with what is shown, so no click can fall between.
            setReadFor(person);
            if (iAmLead(sid)) return;
            const own = readOwnDraft(sid);
            const mine = !!(loadedSeason.current?.madeHere || own?.on);
            const shown = mine ? own : (hasDraft(sid) ? readDraft(sid) : null);
            setAlone(mine);
            setHistory(null);
            setDraft(shown ? fromSaved(shown) : moves.NEW_DRAFT);
        }).catch(unread);
        return () => { left = true; };
    }, [loading, person, seasonId, unread, attempt]);

    // The same expert's other pages draft on the same draft.
    useEffect(() => {
        if (loading || !alone || !person) return undefined;
        const sid = seasonId();
        return followOwnDraft(() => {
            const own = readOwnDraft(sid);
            // What was just done here is not written yet, and must not be taken back.
            if (own && acted.current === null) setDraft(held => fromSaved(own, held));
        });
    }, [loading, alone, person, seasonId, attempt]);

    // Persist State
    useEffect(() => {
        if (!loading && acted.current !== null && render > acted.current) {
            acted.current = null;
            const state = { draftedPlayers, ourPicksLeft, currentPick };
            if (!alone) writeDraft(seasonId(), state);
            else writeOwnDraft(seasonId(), { ...state, on: true });
        }
    }, [draftedPlayers, ourPicksLeft, currentPick, loading, seasonId, alone]);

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
        return true;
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

    /** A number two players hold: one keeps it. */
    const keepPick = useCallback((pickNumber, playerId) => {
        if (!editable()) return;
        saveHistory();
        act(moves.keepPick(draft, pickNumber, playerId));
    }, [draft, act, saveHistory, editable]);

    const undoAction = useCallback(() => {
        if (!history || !editable()) return;
        act(history);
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
        act(moves.resetPicks(draft));
    }, [draft, act, seasonId, editable, alone]);

    const resetSignings = useCallback(() => {
        if (!editable()) return;
        setHistory(null);
        act(moves.resetSignings(draft));
    }, [draft, act, editable]);

    /**
     * Switches between your own draft and the lead's. Yours is kept as you left
     * it; `fresh` replaces it with what is on screen, as a first one starts.
     */
    const setIndependent = useCallback(async (on, { fresh = false } = {}) => {
        const sid = seasonId();
        if (repository.canSignIn()) await whenSignInChecked();
        await openOwnDraft(sid);
        if (!ownDraftRead()) {
            setRefusal({ message: 'Your own draft could not be read. Reload to try again.' });
            return;
        }
        const own = (fresh ? null : readOwnDraft(sid)) ?? { draftedPlayers, ourPicksLeft, currentPick };
        // Kept first: a reload has to find the draft left here.
        writeOwnDraft(sid, { ...own, on });
        const shown = on ? own : (hasDraft(sid) ? readDraft(sid) : null);
        // Changing which draft is shown is not a move to save.
        acted.current = null;
        setHistory(null);
        setAlone(on);
        setDraft(shown ? fromSaved(shown) : moves.NEW_DRAFT);
    }, [draftedPlayers, ourPicksLeft, currentPick, seasonId]);

    // Every row carries the id its review settled (utils/picksImport).
    const importDraftState = useCallback(async (imported) => {
        if (!editable()) return;
        await ensureAllPlayers();
        saveHistory();
        const year = loadedSeason.current?.year ?? draftYear();
        // Rows naming somebody already in the league are left out, and said so.
        const { kept, said } = leaveOutEntered(imported.draftedPlayers, year, byId);
        if (said) setRefusal({ message: said });

        act(held => moves.importPicks(held, { ...imported, draftedPlayers: kept }, pool, sessionTeam()));
    }, [act, saveHistory, pool, editable]);

    return {
        players: players || [],
        ourPicksLeft: ourPicksLeft || [],
        draftedPlayers: draftedPlayers || [],
        yourPicks: yourPicks || [],
        currentPick,
        loading,
        // The season what is above belongs to.
        loadedSeasonId: seasonId(),
        draftEditable: !loading && editable(),
        draftRefusal: refusal,
        independent: alone,
        // Watching the lead's draft, with nothing of one's own to change.
        following: !loading && !alone && !iAmLead(seasonId())
            && canEdit({ kind: 'stage' }),
        setIndependent,
        columnOrder: getColumnOrder(),
        draftPlayer,
        swapPick,
        keepPick,
        restartDraft: restart,
        draftStuck: stuck,
        refreshPool,
        signUndrafted,
        undoAction,
        undoDraft,
        updateOurPicks,
        resetDraft,
        resetSignings,
        importDraftState
    };
};

export default useDraftState;
