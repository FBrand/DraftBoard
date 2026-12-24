import { useState, useEffect, useCallback, useRef } from 'react';
import { openProspects } from '../data/prospectStore';
import { openBoardEntries } from '../data/boardEntries';
// The one derivation of "who is in this class", shared with the scouting pool.
// I wrote a second copy of this in boardEntries before noticing it existed.
import { castFromEntries as poolFromEntries } from '../data/boardPool';
import { readStage, removeStage, openStages } from '../data/stageStore';
import { joinIndex, findJoin } from '../utils/pickJoin';
import { openDepthCharts } from '../data/depthChartStore';
import { readDraft, writeDraft, hasDraft, openDraft, iAmLead, DRAFT_STATE } from '../data/draftStore';
import { repository } from '../data/repository';
import { readOwnDraft, writeOwnDraft } from '../data/ownDraft';
import { canEdit } from '../utils/permissions';
import { PLAYERS } from '../utils/playerRegistry';
import { reconcileDraft } from '../utils/draftReconcile';
import { openSetup } from '../utils/seasonInit';
import { viewedSeason } from '../utils/boardRegistry';
import { getColumnOrder } from '../utils/appSettings';

// Which season's copy of this stage. Read at call time, never cached: the
// answer changes when somebody switches season, and a stage holding the
// previous answer would write one season's work into another's key.

import { openBoards, boardBySlug } from '../utils/boardRegistry';
import { latestDraftPick, pickNumberOf, isDraftPick, isUndraftedSigning, roundForPick, lastDraftPick, enteredElsewhen } from '../utils/draftPhase';
import { TEAM_CONFIG } from '../constants';
import { resolve as resolvePlayer, resolveAll, setFacts, setFactsMany, byId } from '../utils/playerRegistry';
import { getSessionTeam as sessionTeam, draftYear } from '../utils/appSettings';
import { ensureAllPlayers } from '../utils/seasonPlayers';

/**
 * Whose pick this is, asked of the club that made it.
 *
 * The app used to answer this from picks.txt — the picks we owned going INTO
 * the draft — which is a different question. Picks get traded: five of the
 * nine in the shipped season went elsewhere, so Spencer Fano, taken ninth by
 * Cleveland, painted as a Chief on the board.
 */

/**
 * Writes what a completed draft says about the players in it.
 *
 * A draft read from DraftBoard_Picks.csv never passes through draftPlayer, so
 * nothing recorded who took whom — the cards showed no team, no pick and no
 * round even though the draft was over. Resolved in one batch, because this
 * runs over every pick in the draft.
 */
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
import { findMatchingPlayerIndex, buildNameIndex, findMatchingIndex, indexOfPlayer } from '../utils/nameMatcher';

const DRAFT_STORAGE_KEY = 'nfl_draft_board_state';
const IS_LIVE_SYNC_KEY = 'nfl_draft_live_sync';

const chimeAudio = new Audio(`${import.meta.env.BASE_URL}nfl-draft-chime.mp3`);
chimeAudio.volume = 0.4;

const chopAudio = new Audio(`${import.meta.env.BASE_URL}chiefs_tomahawk_chop.mp3`);
chopAudio.volume = 0.6;

export const useDraftState = () => {
    // The rankings pool, resolved against the registry once at load — see
    // reconcileDraft()'s comment. A ref, not state: the live-follow effect
    // below needs to re-run reconciliation against it on every remote
    // snapshot without re-fetching or re-resolving anything, and it must
    // never trigger a render on its own.
    const poolRef = useRef([]);
    const [players, setPlayers] = useState([]);
    const [ourPicksLeft, setOurPicksLeft] = useState([]);
    const [draftedPlayers, setDraftedPlayers] = useState([]);
    const [yourPicks, setYourPicks] = useState([]);
    const [currentPick, setCurrentPick] = useState(1);
    const [remotePicks, setRemotePicks] = useState([]);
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
    const acted = useRef(false);

    // Working on your own draft rather than following the lead's (SPEC §6).
    // Settled at load: switching reloads the page.
    const alone = useRef(false);

    // A season you are only looking at is a record. The lead's draft is shared,
    // so it also closes when the season viewers see has moved past it. Somebody
    // following has nothing of his own to change.
    const editable = useCallback(() => canEdit({ kind: 'stage', shared: iAmLead(seasonId()) })
        && (!repository.isLive() || iAmLead(seasonId()) || alone.current), [seasonId]);

    const saveHistory = useCallback(() => {
        acted.current = true;
        setHistory({ players, ourPicksLeft, currentPick, draftedPlayers, yourPicks });
    }, [players, ourPicksLeft, currentPick, draftedPlayers, yourPicks]);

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
                poolRef.current = parsedPlayers;

                // Picks as documents — see data/draftStore.js. The blob is the
                // older shape: read once, written out as picks, and dropped.
                const sid = seasonId();
                const own = repository.isLive() && !iAmLead(sid) ? readOwnDraft(sid) : null;
                alone.current = !!own?.on;
                let savedState = alone.current ? own : (hasDraft(sid) ? readDraft(sid) : null);
                if (!savedState) {
                    const blob = readStage(DRAFT_STORAGE_KEY, sid);
                    if (blob) {
                        writeDraft(sid, blob);
                        removeStage(DRAFT_STORAGE_KEY, sid);
                        savedState = blob;
                    }
                }

                if (savedState) {
                    try {
                        // Already a document — the stage store parses on the
                        // way out, so there is nothing left to parse here.
                        const parsedState = savedState;
                        const savedDrafted = Array.isArray(parsedState.draftedPlayers) ? parsedState.draftedPlayers : [];
                        const savedKCLeft = Array.isArray(parsedState.ourPicksLeft) ? parsedState.ourPicksLeft : [];

                        // Both joins, now id-first for anyone the registry
                        // already knows — see reconcileDraft()'s own comment.
                        const { players: reconciledPlayers, draftedPlayers: enrichedDrafted } = reconcileDraft(parsedPlayers, savedDrafted);

                        // A draft loaded from file never passed through
                        // draftPlayer, so nothing had recorded what it says
                        // about these players. Their cards showed no team, no
                        // pick and no round despite the draft being complete.
                        //
                        // Resolving them is also what gives each pick the id it
                        // is ABOUT. Without it a pick knew only a name, and
                        // correcting a drafted player's spelling made his pick
                        // stop finding him. This runs BEFORE the state is set,
                        // because the identified picks are the ones that have
                        // to land — setting the un-identified ones first and
                        // computing ids afterwards left them exactly as they
                        // were.
                        // Only a local store can hold picks that are not yet on
                        // their players; a shared one derives them from there.
                        const draftedIds = repository.isLive()
                            ? enrichedDrafted.map(p => p.playerId ?? null)
                            : recordDraftFacts(enrichedDrafted);
                        const identified = enrichedDrafted.map((p, i) => (
                            p.playerId ? p : { ...p, playerId: draftedIds[i] ?? null }
                        ));

                        setPlayers(reconciledPlayers);
                        setOurPicksLeft(savedKCLeft);
                        setCurrentPick(typeof parsedState.currentPick === 'number' ? parsedState.currentPick : 1);
                        setDraftedPlayers(identified);

                        // yourPicks = all enriched entries where draftedByUs is persisted as true
                        setYourPicks(identified.filter(p => p.draftedByUs));

                        setRemotePicks(Array.isArray(parsedState.remotePicks) ? parsedState.remotePicks : []);

                    } catch {
                        console.warn("Corrupted localStorage, using fresh data");
                        setPlayers(parsedPlayers);
                    }
                } else {
                    setPlayers(parsedPlayers);
                }
            } catch (error) {
                console.error("Error loading data:", error);
            } finally {
                setLoading(false);
            }
        };

        loadInitialData();
    }, []);

    // Live sync — an expert's pick reaches every open board within about a
    // second, the same way ScoutingView already follows a board's entries.
    // `players` is what actually changes on a pick (draftStore.js: a pick is
    // recorded ON THE PLAYER, not in a separate picks collection);
    // `draft_state` is turn-tracking (currentPick/ourPicksLeft/remotePicks)
    // only. Both are cheap to re-adopt because the pool was already resolved
    // once in loadInitialData — see reconcileDraft()'s comment for why that
    // is what makes re-running this per snapshot safe. Deliberately does NOT
    // call recordDraftFacts: a remote pick already carries a full registry
    // record (that is what following `players` means), so there is nothing
    // left to resolve — recordDraftFacts exists for a draft loaded from a
    // file that never passed through a real pick, which this is not.
    useEffect(() => {
        if (loading || !repository.isLive() || alone.current) return undefined;
        const sid = seasonId();

        const adopt = () => {
            const savedState = hasDraft(sid) ? readDraft(sid) : null;
            if (!savedState) return;
            const { players: nextPlayers, draftedPlayers: nextDrafted } = reconcileDraft(
                poolRef.current,
                Array.isArray(savedState.draftedPlayers) ? savedState.draftedPlayers : [],
            );
            setPlayers(nextPlayers);
            setDraftedPlayers(nextDrafted);
            setYourPicks(nextDrafted.filter(p => p.draftedByUs));
            if (Array.isArray(savedState.ourPicksLeft)) setOurPicksLeft(savedState.ourPicksLeft);
            // Cold-start-only derivation lives in loadInitialData; a remote
            // snapshot's own currentPick is the answer, never re-derived from
            // the highest pick seen — that would reset whose turn it is on
            // every single live update.
            if (typeof savedState.currentPick === 'number') setCurrentPick(savedState.currentPick);
            if (Array.isArray(savedState.remotePicks)) setRemotePicks(savedState.remotePicks);
        };

        const stopPlayers = repository.follow(PLAYERS, adopt);
        const stopDraft = repository.follow(DRAFT_STATE, adopt);
        return () => { stopPlayers(); stopDraft(); };
    }, [loading]);

    // Persist State
    useEffect(() => {
        if (!loading && acted.current) {
            acted.current = false;
            const state = { players, ourPicksLeft, currentPick, draftedPlayers, yourPicks, remotePicks };
            if (alone.current) writeOwnDraft(seasonId(), { ...state, on: true });
            else writeDraft(seasonId(), state);
        }
    }, [players, ourPicksLeft, currentPick, draftedPlayers, yourPicks, remotePicks, loading]);

    // Persist Live Sync setting
    useEffect(() => {
        localStorage.setItem(IS_LIVE_SYNC_KEY, isLiveSync);
    }, [isLiveSync]);

    /** Whether a pick is already recorded for him, whatever the card says. */
    const alreadyTaken = useCallback(
        player => !!player.id && draftedPlayers.some(d => (d.playerId ?? d.id) === player.id),
        [draftedPlayers],
    );

    const tooLate = useCallback((playerId) => {
        const him = playerId ? byId(playerId) : null;
        const year = loadedSeason.current?.year ?? draftYear();
        if (!enteredElsewhen(him, year)) return false;
        setRefusal({ message: `${him.name} entered the league in ${him.draftYear}, so he cannot be picked in ${year}.` });
        return true;
    }, []);

    const draftPlayer = useCallback((player) => {
        if (player.drafted || !editable()) return;
        // A typed name has no id yet, and the pick must carry one.
        const playerId = player.id ?? resolvePlayer({ name: player.name, position: player.position, school: player.school });
        if (alreadyTaken({ id: playerId })) return;
        if (tooLate(playerId)) return;
        // A pick is undone by its number, so nothing older is left to restore.
        acted.current = true;
        setHistory(null);

        const pickNumber = currentPick;
        const isOurPick = ourPicksLeft.includes(pickNumber);

        // Infer team from remotePicks (if we have the draft order loaded)
        // Use robust Number conversion to avoid type mismatch (string vs number)
        const remoteMatch = remotePicks.find(rp =>
            (rp.overall !== undefined && Number(rp.overall) === Number(pickNumber)) ||
            (rp.number !== undefined && Number(rp.number) === Number(pickNumber))
        );

        const team = isOurPick ? TEAM_CONFIG.abbreviation : (remoteMatch?.team || '-');

        // `player` came from a card already resolved to render it — id-first,
        // never bare-name matching for a normal draft/sign action. The real
        // fallback case is UnrankedModal's typed-name-with-no-id path.
        const matchIdx = indexOfPlayer(player, players);
        
        setPlayers(prev => prev.map((p, idx) =>
            idx === matchIdx
                ? { ...p, drafted: true, pickNumber, draftedByUs: isOurPick, team }
                : p
        ));

        // The id is what a pick is ABOUT. Without it the only link back to the
        // player was his name, and a name is not an identity.
        const draftedPlayer = {
            ...player,
            playerId,
            drafted: true, pickNumber, draftedByUs: isOurPick, team,
        };
        setDraftedPlayers(prev => [...prev, draftedPlayer]);

        if (isOurPick) {
            setYourPicks(prev => [...prev, draftedPlayer]);
            // Remove this pick from ourPicksLeft since it's been used
            setOurPicksLeft(prev => prev.filter(pk => pk !== pickNumber));
        }

        // A pick is a fact about the player, not an opinion, so it goes on his
        // record rather than only into this session's draft state. The round
        // comes from the stated boundaries (constants.DRAFT_ROUND_ENDS), not
        // from dividing the pick number, which compensatory picks break.
        const id = playerId;
        if (id && !alone.current) {
            // Marked when this is not the live draft — see draftStore.iAmLead.
            // A pick is a fact on a PLAYER and the players collection is shared,
            // so without this every expert running a what-if writes his picks
            // onto everybody's player cards. The rules cannot tell the two
            // apart: the same collection carries names and schools that an
            // expert should publish, and only the caller knows which this is.
            setFacts(id, {
                isUdfa: false,
                draftYear: seasonYear(),
                draftPick: pickNumber,
                draftRound: roundForPick(pickNumber),
                team,
            }, privatePick());
        }

        triggerChime();
        setCurrentPick(prev => prev + 1);
    }, [currentPick, ourPicksLeft, remotePicks, players, triggerChime, privatePick, alreadyTaken, editable, tooLate]);

    /** The same pick, a different player. The number, club and whose pick it was stay. */
    const swapPick = useCallback((pickNumber, player) => {
        const old = draftedPlayers.find(p => isDraftPick(p) && pickNumberOf(p) === pickNumber);
        if (!old || !editable()) return;
        const playerId = player.id ?? resolvePlayer({ name: player.name, position: player.position, school: player.school });
        if (alreadyTaken({ id: playerId })) return;
        if (tooLate(playerId)) return;
        saveHistory();

        const taken = { drafted: true, pickNumber, draftedByUs: old.draftedByUs, team: old.team };
        const out = indexOfPlayer(old, players);
        const at = indexOfPlayer(player, players);
        setPlayers(prev => prev.map((p, idx) => {
            if (idx === at) return { ...p, ...taken };
            return idx === out ? { ...p, drafted: false, pickNumber: null, draftedByUs: false, team: null } : p;
        }));
        const next = { ...(players[at] ?? player), ...taken, playerId };
        const replace = list => list.map(p => (p === old || (isDraftPick(p) && pickNumberOf(p) === pickNumber) ? next : p));
        setDraftedPlayers(replace);
        setYourPicks(replace);
    }, [draftedPlayers, players, saveHistory, alreadyTaken, editable, tooLate]);

    /**
     * Signs an undrafted free agent. Deliberately NOT draftPlayer: that stamps
     * the current pick number on the player and advances the draft, so signing
     * from the UDFA board consumed a real pick and recorded the signing as, say,
     * pick 10. UDFA signings sit past the end of the draft (258+) — the number
     * is an identifier, not a pick — and `currentPick` never moves.
     */
    const signUndrafted = useCallback((player) => {
        if (player.drafted || !editable()) return;
        const playerId = player.id ?? resolvePlayer({ name: player.name, position: player.position, school: player.school });
        if (alreadyTaken({ id: playerId })) return;
        if (tooLate(playerId)) return;
        saveHistory();

        // Signings are numbered on from the end of the draft. UDFA rows read
        // from the CSV carry a label instead of a number and contribute
        // nothing to the count, which is fine — the number only has to be
        // unique and after the draft.
        const lastUdfaPick = draftedPlayers.reduce((max, p) => {
            if (!isUndraftedSigning(p)) return max;
            const n = Number(p.pickNumber);
            return Number.isFinite(n) ? Math.max(max, n) : max;
        }, lastDraftPick());
        const pickNumber = lastUdfaPick + 1;
        // An explicitly empty team is "signed, no club yet" and must survive;
        // only an absent key falls back to whose offseason this is.
        const club = player.team === undefined ? sessionTeam() : (player.team || null);
        const signed = { ...player, playerId, drafted: true, pickNumber, draftedByUs: club === sessionTeam(), team: club };

        // `player` came from a card already resolved to render it — id-first,
        // never bare-name matching for a normal draft/sign action. The real
        // fallback case is UnrankedModal's typed-name-with-no-id path.
        const matchIdx = indexOfPlayer(player, players);
        setPlayers(prev => prev.map((p, idx) => (idx === matchIdx ? { ...p, ...signed } : p)));
        setDraftedPlayers(prev => [...prev, signed]);

        // Going undrafted is just as much a league-entry fact as being picked.
        const id = playerId;
        // Same reason as a drafted pick: an undrafted signing is a fact on a
        // player, and only the live draft's signings belong to everybody.
        if (id && !alone.current) {
            setFacts(id, {
                isUdfa: true, draftYear: seasonYear(), draftPick: null, draftRound: null, team: club,
            }, privatePick());
        }
    }, [draftedPlayers, players, saveHistory, privatePick, alreadyTaken, editable, tooLate]);

    const undoAction = useCallback(() => {
        if (!history || !editable()) return;
        acted.current = true;
        setPlayers(history.players);
        setOurPicksLeft(history.ourPicksLeft);
        setCurrentPick(history.currentPick);
        setDraftedPlayers(history.draftedPlayers);
        setYourPicks(history.yourPicks);
        setHistory(null);
    }, [history, editable]);

    /** The draft screen's undo: the last edit, else the latest pick, however often. */
    const undoDraft = useCallback(() => {
        if (!editable()) return;
        if (history) { undoAction(); return; }
        const last = latestDraftPick(draftedPlayers);
        if (!last) return;
        acted.current = true;
        const pickNumber = pickNumberOf(last);
        const at = indexOfPlayer(last, players);
        setPlayers(prev => prev.map((p, idx) =>
            idx === at ? { ...p, drafted: false, pickNumber: null, draftedByUs: false, team: null } : p
        ));
        setDraftedPlayers(prev => prev.filter(p => p !== last));
        setYourPicks(prev => prev.filter(p => pickNumberOf(p) !== pickNumber));
        if (last.draftedByUs) setOurPicksLeft(prev => [...new Set([...prev, pickNumber])].sort((a, b) => a - b));
        setCurrentPick(pickNumber);
    }, [history, undoAction, draftedPlayers, players, editable]);

    const updateOurPicks = useCallback((newPicks) => {
        if (!editable()) return;
        saveHistory();
        setOurPicksLeft(newPicks);
    }, [saveHistory, editable]);

    // Clears the draft only, in place: no reload, because this happens on air.
    const resetDraft = useCallback(() => {
        if (!editable()) return;
        acted.current = true;
        setHistory(null);
        if (!alone.current) removeStage(DRAFT_STORAGE_KEY, seasonId());
        const ours = draftedPlayers.filter(p => p.draftedByUs && isDraftPick(p)).map(pickNumberOf);
        setOurPicksLeft(prev => [...new Set([...prev, ...ours])].sort((x, y) => x - y));
        setPlayers(prev => prev.map(p =>
            p.drafted ? { ...p, drafted: false, pickNumber: null, draftedByUs: false, team: null } : p
        ));
        setDraftedPlayers([]);
        setYourPicks([]);
        setCurrentPick(1);
    }, [draftedPlayers, seasonId, editable]);

    /** Switches between your own draft and the lead's. Yours starts from what is on screen. */
    const setIndependent = useCallback((on) => {
        const sid = seasonId();
        const own = readOwnDraft(sid) ?? { draftedPlayers, ourPicksLeft, currentPick, remotePicks };
        writeOwnDraft(sid, { ...own, on });
        window.location.reload();
    }, [draftedPlayers, ourPicksLeft, currentPick, remotePicks, seasonId]);

    const importDraftState = useCallback(async (importedState) => {
        if (!editable()) return;
        await ensureAllPlayers();
        saveHistory();
        const { draftedPlayers: importedDrafted, ourPicksLeft: importedKCLeft } = importedState;

        if (Array.isArray(importedKCLeft)) {
            setOurPicksLeft(importedKCLeft);
        }

        // Enrich imported player objects with ranking metadata if available.
        // draftedByUs: trust the imported flag (importedKCLeft is *remaining* picks, not historical).
        // The CSV import sets draftedByUs on each entry; fall back to checking if team === KC.
        // Loading picks is a person adding them, so a name nobody has seen gets
        // its record here. The saves that follow never create one.
        const named = importedDrafted.filter(p => !p.playerId && p.name);
        const found = resolveAll(named.map(p => ({ name: p.name, position: p.position, school: p.school })));
        const idOf = new Map(named.map((p, i) => [p, found[i]]));
        // Rows naming somebody already in the league are left out, and said so.
        const year = loadedSeason.current?.year ?? draftYear();
        const out = [];
        const allowed = importedDrafted.filter(p => {
            const him = byId(p.playerId ?? idOf.get(p) ?? '');
            if (!enteredElsewhen(him, year)) return true;
            out.push(`${him.name} (${him.draftYear})`);
            return false;
        });
        if (out.length) setRefusal({ message: `Left out, already in the league: ${out.join(', ')}.` });

        const playersIndex = buildNameIndex(players);
        const enrichedDrafted = allowed.map(id => {
            // Imported rows never carry a registry id (sessionSerializer's
            // columns are overall/player/position/team) so resolvePlayerIndex
            // would always fall through to this anyway - qualify directly by
            // position instead, and reuse the pre-built index rather than
            // rebuilding it per row (resolvePlayerIndex builds its own each
            // call, which for ~300 picks is the difference that mattered).
            const matchIdx = findMatchingIndex(id.name, playersIndex, id);
            const draftedByUs = id.draftedByUs === true || id.team === TEAM_CONFIG.abbreviation;
            if (matchIdx !== -1) {
                const playerFromRankings = players[matchIdx];
                return {
                    ...playerFromRankings,
                    pickNumber: id.pickNumber,
                    team: id.team,
                    drafted: true,
                    draftedByUs
                };
            }
            return { ...id, draftedByUs };
        });

        setDraftedPlayers(enrichedDrafted);

        // Update players availability
        const enrichedDraftedIndex = joinIndex(enrichedDrafted);
        setPlayers(prev => prev.map(p => {
            const matchIdx = findJoin(p, enrichedDraftedIndex);
            if (matchIdx !== -1) {
                const match = enrichedDrafted[matchIdx];
                return {
                    ...p,
                    drafted: true,
                    pickNumber: match.pickNumber,
                    team: match.team,
                    draftedByUs: match.draftedByUs
                };
            }
            return { ...p, drafted: false, pickNumber: null, team: null, draftedByUs: false };
        }));

        // yourPicks: all that were drafted by us
        const newYourPicks = enrichedDrafted.filter(dp => dp.draftedByUs);
        setYourPicks(newYourPicks);

        // Update current pick
        const lastPick = enrichedDrafted.reduce((max, p) => Math.max(max, p.pickNumber), 0);
        setCurrentPick(lastPick + 1);
    }, [saveHistory, players, editable]);

    // Live Sync Polling
    useEffect(() => {
        if (!isLiveSync || loading) return;

        let provider = null;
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
            const picks = await provider.fetchDraftData();
            if (!picks || picks.length === 0 || !editable()) return;

            // Following a feed is something this person switched on.
            acted.current = true;
            setRemotePicks(picks);

            setPlayers(prevPlayers => {
                if (!Array.isArray(prevPlayers)) return [];
                let updatedPlayers = [...prevPlayers];
                let updatedDrafted = [...draftedPlayers];
                let updatedYourPicks = [...yourPicks];
                let updatedKCLeft = [...ourPicksLeft];
                let maxOverall = currentPick;
                let changed = false;
                // updatedPlayers only has existing entries replaced in place below
                // (never grown), so its name index stays valid for the whole loop.
                const updatedPlayersIndex = buildNameIndex(updatedPlayers);

                // 1. Update pick assignments (Trades)
                const chiefsPicks = picks
                    .filter(p => p.team === TEAM_CONFIG.abbreviation && !p.player)
                    .map(p => p.overall);

                if (JSON.stringify([...chiefsPicks].sort((a, b) => a - b)) !== JSON.stringify([...updatedKCLeft].sort((a, b) => a - b))) {
                    setOurPicksLeft(chiefsPicks);
                    changed = true;
                }

                // 2. Process picks with players
                picks.forEach(rp => {
                    if (rp.player) {
                        const isOurPick = (rp.team === TEAM_CONFIG.abbreviation);

                        // Bare name match, no qualifier available - ESPNProvider.js
                        // only extracts { name: pick.athlete.displayName } from
                        // ESPN's real payload, which does carry a stable athlete
                        // id and position, just not read yet. Same bug class as
                        // the id-first fixes elsewhere in this file; deferred,
                        // since ESPN sync is an explicit proof-of-concept not
                        // used on the public instance (see CLAUDE.md) - fixing
                        // this properly means touching the provider too.
                        const playerIndex = findMatchingIndex(rp.player.name, updatedPlayersIndex);

                        if (playerIndex !== -1) {
                            const existingPlayer = updatedPlayers[playerIndex];

                            if (!existingPlayer.drafted) {
                                // Newly drafted ranked player
                                const player = { ...existingPlayer };
                                player.drafted = true;
                                player.pickNumber = rp.overall;
                                player.draftedByUs = isOurPick;
                                player.team = rp.team;

                                updatedPlayers[playerIndex] = player;
                                updatedDrafted.push(player);
                                if (player.draftedByUs) {
                                    updatedYourPicks.push(player);
                                }
                                changed = true;
                            } else {
                                // Already drafted. Check for trade updates
                                if (existingPlayer.team !== rp.team || existingPlayer.pickNumber !== rp.overall) {
                                    const updatedP = { ...existingPlayer, team: rp.team, pickNumber: rp.overall, draftedByUs: isOurPick };
                                    updatedPlayers[playerIndex] = updatedP;

                                    const draftIdx = updatedDrafted.findIndex(dp => dp.name === existingPlayer.name);
                                    if (draftIdx !== -1) updatedDrafted[draftIdx] = updatedP;

                                    const yourIdx = updatedYourPicks.findIndex(dp => dp.name === existingPlayer.name);
                                    if (isOurPick && yourIdx === -1) {
                                        updatedYourPicks.push(updatedP);
                                    } else if (!isOurPick && yourIdx !== -1) {
                                        updatedYourPicks.splice(yourIdx, 1);
                                    }
                                    changed = true;
                                }
                            }
                        } else {
                            // Player NOT found on rankings board (Unranked)
                            // Same deferred ESPN gap as above - no qualifier
                            // available without touching ESPNProvider.js.
                            const unrankedIdx = findMatchingPlayerIndex(rp.player.name, updatedDrafted);

                            if (unrankedIdx === -1) {
                                // New unranked player via live sync
                                const newUnranked = {
                                    name: rp.player.name,
                                    position: "URA", // Unranked Placeholder
                                    drafted: true,
                                    pickNumber: rp.overall,
                                    draftedByUs: isOurPick,
                                    team: rp.team
                                };
                                updatedDrafted.push(newUnranked);
                                if (isOurPick) {
                                    updatedYourPicks.push(newUnranked);
                                }
                                changed = true;
                            } else {
                                // Existing unranked player. Check for trade updates
                                const existingUnranked = updatedDrafted[unrankedIdx];
                                if (existingUnranked.team !== rp.team || existingUnranked.pickNumber !== rp.overall) {
                                    const updatedUnranked = { ...existingUnranked, team: rp.team, pickNumber: rp.overall, draftedByUs: isOurPick };
                                    updatedDrafted[unrankedIdx] = updatedUnranked;

                                    const yourIdx = updatedYourPicks.findIndex(dp => dp.name === existingUnranked.name);
                                    if (isOurPick && yourIdx === -1) {
                                        updatedYourPicks.push(updatedUnranked);
                                    } else if (!isOurPick && yourIdx !== -1) {
                                        updatedYourPicks.splice(yourIdx, 1);
                                    }
                                    changed = true;
                                }
                            }
                        }

                        if (rp.overall >= maxOverall) {
                            maxOverall = rp.overall + 1;
                        }
                    }
                });

                if (maxOverall > currentPick) {
                    changed = true;
                    // Note: setPlayers runs synchronously inside the interval, but since React 18 strict mode
                    // could run it twice, we should technically keep side effects out. However, auto-play policies
                    // will block silent duplicates anyway, and it's safe enough for a fast tick.
                    triggerChime();
                }

                if (changed) {
                    setDraftedPlayers(updatedDrafted);
                    setYourPicks(updatedYourPicks);
                    setCurrentPick(maxOverall);
                    return updatedPlayers;
                }
                return prevPlayers;
            });
        };

        poll();
        const interval = setInterval(poll, 30000);
        return () => clearInterval(interval);
    }, [isLiveSync, loading, draftedPlayers, yourPicks, ourPicksLeft, currentPick, triggerChime, editable]);

    /**
     * Moves a player into a tier on the draft board.
     *
     * The board is editable during a draft for the same reason Scouting's is:
     * a player rises or falls on Friday night and the board has to say so
     * before you are on the clock. It writes round and tier on the pool, which
     * the existing persistence effect saves — no separate store, so the board
     * you edit is the board you drafted from.
     */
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
        independent: alone.current,
        // Watching the lead's draft, with nothing of one's own to change.
        following: !loading && !alone.current && repository.isLive() && !iAmLead(seasonId())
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
