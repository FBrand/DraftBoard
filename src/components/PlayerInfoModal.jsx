import React, { useState, useMemo, useCallback, useEffect } from 'react';
import ScoutingControls from './ScoutingControls';
import * as scoutingState from '../utils/scoutingState';
import { rankBoard } from '../utils/boardRanking';
import { applyEntry } from '../utils/boardEdits';
import useBoardRankings from '../hooks/useBoardRankings';

import { allBoards, boardById, linkedBoard } from '../utils/boardRegistry';
import { voiceName } from '../utils/people';
import { currentSeason, listSeasons, viewedSeason } from '../utils/seasons';
import { cardBoards } from '../utils/cardBoards';
import { mayPlace } from '../utils/boardPlayers';
import { myVoice, remarksFor, voicesFor, addRemark, removeRemark, openEvaluations, remarkPaths } from '../utils/evaluations';
import useStoreChanges from '../hooks/useStoreChanges';

// The player card, opened by right-click / long-press on a player anywhere
// OUTSIDE Scouting — the draft board, UDFA, and the Roster/FA depth charts.
//
// What it can edit depends on the STAGE it was opened from, because the two
// kinds of correction belong to different stages.
//
// On Draft and UDFA you are working the class: the board is the subject, so a
// round, a tier or a tag is exactly the thing you reach for, and `editsOpinions`
// is set. On the Roster and in Free Agency you are looking at one player out
// of context, where re-ranking him on somebody's draft board is not a thing
// you do from a depth chart — there the useful correction is a fact: his
// school is wrong, he was a fourth-rounder not a third, he came from
// Tennessee. Facts are editable on every stage; opinions only where a board
// is what you are looking at.
//
// Scouting does not use this card at all — it has the whole board on screen
// and edits opinions in its own docked panel.
//
// EVALUATIONS are the exception, and they are not an inconsistency. A remark
// is not a placement: it belongs to the author rather than the board, it is
// stamped with the season it was made in, and it goes on growing after the
// board that ranked the player is frozen. It is also the only way to say
// anything at all about a veteran, who was never in a draft class anybody
// here ranked — so +/-/• can be written from this card, on any player, while
// round and tier cannot.
//
// `player` may be a full player object (Draft/UDFA cards) or just
// `{ name, position }` (roster slots hold names, not player records).
// `players` is the full ranked pool, needed because total and position rank
// are DERIVED per board (see boardRanking.js) rather than stored: paging to
// another analyst's board has to re-rank the whole pool under that board's
// tiers and ordering, or the card would keep showing the loaded rankings'
// numbers no matter which board you were looking at.
export default function PlayerInfoModal({ player, players = [], onClose, editsOpinions = false }) {
    const [activeBoard, setActiveBoard] = useState(() => (
        linkedBoard(new URLSearchParams(window.location.search).get('board')) ?? allBoards()[0]
    )?.id ?? null);
    // Every board ever, not just this season's: a player card reaching back
    // into past scouting is the point of keeping old boards at all.
    const [boardList] = useState(() => allBoards());
    const [boards, setBoards] = useState(() => Object.fromEntries(boardList.map(b => [b.id, scoutingState.loadState(b.id)])));

    // Nothing may be saved over a board that was never read.
    useEffect(() => {
        if (!player) return;
        scoutingState.openBoardStates(boardList.map(b => b.id)).then(() => setBoards(
            Object.fromEntries(boardList.map(b => [b.id, scoutingState.loadState(b.id)])),
        ));
    }, [player, boardList]);


    // Memoised: a fresh `?? []` each render would invalidate everything below
    // it, re-ranking the whole pool on every render.
    const entries = useMemo(() => boards[activeBoard]?.entries ?? [], [boards, activeBoard]);
    const entryById = useMemo(
        () => new Map(entries.filter(e => e.playerId).map(e => [e.playerId, e])),
        [entries],
    );
    const entryFor = useCallback((name, qualifier) => entryById.get(qualifier?.id) ?? null, [entryById]);

    // Each analyst ranks a different pool (their own rankings file), so paging
    // boards has to re-rank against that board's players — not re-rank one
    // shared list three times, which would give the same number every time.
    // Every board, but only once a card is actually open.
    //
    // This component is always mounted — App renders it with player={null}
    // and it returns null — so asking for every board's entries here meant
    // every page load paid for all four, 1,312 documents, including the
    // viewer who only ever watches the draft board and never opens a card.
    // Gating on `player` keeps the paging above correct (it needs each
    // analyst's own pool, or the ‹/› arrows would re-rank one shared list and
    // report the same number for everybody) while charging for it only when
    // somebody is looking.
    const { pools } = useBoardRankings(players, { allBoards: !!player });
    const pool = pools?.[activeBoard] ?? players;

    // Ranking the pool is the same work Scouting does for its own view; it's
    // recomputed only when the board changes, not on every render.
    const ranked = useMemo(() => rankBoard(pool, entryFor), [pool, entryFor]);
    // A card carries `id`, a pick `playerId`. A roster veteran is in no
    // ranking, so what the caller handed over stands.
    const asked = player?.id ?? player?.playerId ?? null;
    const resolved = useMemo(() => {
        if (!player) return null;
        return (asked && ranked.find(p => p.id === asked)) || { ...player, id: asked };
    }, [player, asked, ranked]);
    const playerId = asked;
    const remarksChanged = useStoreChanges(remarkPaths(playerId));

    // Load this player's remarks when the card opens.
    //
    // Nothing else does it outside Scouting. Remarks are one collection PER
    // PLAYER — `evaluations/{player}/remarks` — so openEvaluations() with no
    // argument is a deliberate no-op (seven hundred players, seven hundred
    // reads to show one card), and ScoutingView is the only caller that ever
    // names an id. Against localStorage that never showed, because loadSync
    // fills a collection the instant anything asks; against a store that
    // answers later, the card read a collection nobody had opened and drew
    // whatever Scouting happened to have left in memory — usually exactly
    // one author, which is what this looked like from the outside.
    //
    // ONE read, and only the first time: repository.ready() resolves from
    // cache once a collection has loaded (repository.js — `if
    // (loaded.has(collection))`), so opening the same card again costs
    // nothing. The whole collection is every author's remarks for this
    // player, which is what the stack below wants anyway. Deliberately not
    // followed: a remark is not a draft pick, and a listener per open card
    // for something written on another screen is not worth the stream.
    useEffect(() => {
        if (playerId) openEvaluations([playerId]);
    }, [playerId]);

    /**
     * Re-read the boards once their entries have actually arrived.
     *
     * `boards` above is read in a useState initialiser, which runs once, at
     * mount. That was fine while every board's entries were loaded before
     * anything could open this card. They are not any more — boot reads the
     * board being looked at and leaves the rest — so the initialiser ran
     * against collections that had not been read yet, got the empty answer
     * they give in that state, and kept it.
     *
     * Empty entries are not a blank card, they are a WRONG one: total and
     * position rank are derived from the entries by rankBoard rather than
     * stored, so a board with none ranks nobody and every number on it comes
     * back null. The card showed ??? for players every analyst has ranked.
     *
     * Keyed on `pools` rather than on the entries load it starts, because
     * loading is not the last thing that happens to a board — seeding it
     * from its rankings file is, and that runs inside the same pass. Reading
     * when the entries merely arrived would take the pre-seed answer for a
     * board that was about to be filled in. ScoutingView keys its own
     * re-read on exactly this, for exactly this reason.
     */
    useEffect(() => {
        if (!pools) return;
        setBoards(Object.fromEntries(boardList.map(b => [b.id, scoutingState.loadState(b.id)])));
    }, [pools, boardList]);

    /**
     * What everybody has said about him, stacked, grouped by WHO SAID IT.
     *
     * It used to be grouped by board, with each board's remarks fetched under
     * that board's author. Two things were wrong with it and both were
     * invisible from the screen. An analyst's own notes disappeared from the
     * stack as soon as his voice was not the board's — written, stored,
     * acknowledged by the database, and not displayed. And somebody who has
     * written about a player without owning a board could not appear at all,
     * because the list was built by walking boards.
     *
     * A remark is a person's opinion, so the grouping is people. No board is
     * consulted to build this, which is also why a name has to be looked up
     * rather than borrowed from a board label.
     *
     * Only the ranks and tags page with ‹/›. What somebody wrote about a
     * player is worth seeing all at once, whoever wrote it: on a read-only
     * card that stack IS the card's content.
     */
    const allVoiceNotes = useMemo(() => {
        if (!player || !playerId) return [];
        const me = myVoice();
        return voicesFor(playerId)
            .map(({ voiceId, remarks }) => ({
                voiceId,
                // An id with no name published is a real case — a placeholder
                // from a project seeded before that person existed. Labelled,
                // never shown as an id. `voiceName` is readable by anybody,
                // unlike the author record: the card is viewer-facing and this
                // said "Unattributed" to the entire audience.
                label: voiceName(voiceId) ?? 'Unattributed',
                remarks,
            }))
            // Mine first, then by name: the one you are most likely to be
            // looking for, and a stable order for the rest.
            .sort((a, b) => (a.voiceId === me ? -1 : b.voiceId === me ? 1 : a.label.localeCompare(b.label)));
        // The count stands for what is in the store.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [player, playerId, remarksChanged]);


    /**
     * Writes a correction to the board being paged to. Only reachable where
     * `editsOpinions` is set — see the note at the top.
     *
     * Placement here is round and tier only. A rank is a position in an
     * ordering, and this card shows one player out of context; moving him by
     * number would need the whole board, which Scouting has and this does not.
     */
    const saveEntry = useCallback((updated) => {
        if (!activeBoard || !resolved || !playerId) return;
        const board = scoutingState.loadState(activeBoard);
        // No rank from this card: it shows one player out of context.
        const { personalRank: _drop, ...fields } = updated;
        const entries = applyEntry(board.entries, { ...fields, playerId }, ranked, resolved);

        const next = { ...board, entries };
        scoutingState.saveState(activeBoard, next);
        setBoards(prev => ({ ...prev, [activeBoard]: next }));
    }, [activeBoard, resolved, playerId, ranked]);


    const myId = myVoice();
    const remarks = useMemo(
        () => (myId && playerId ? remarksFor(myId, playerId) : []),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [myId, playerId, remarksChanged],
    );

    const handleAddRemark = useCallback((kind, text) => {
        if (!myId || !playerId) return;
        // Stamped with the CURRENT season, not the season of the board being
        // looked at: a note written today is a note from today.
        addRemark(myId, playerId, kind, text, currentSeason()?.id ?? null);
    }, [myId, playerId]);

    const handleRemoveRemark = useCallback((remarkId) => {
        if (!myId || !playerId) return;
        removeRemark(myId, playerId, remarkId);
    }, [myId, playerId]);

    if (!player) return null;

    // The year tells two seasons' boards of one name apart.
    const season = viewedSeason()?.id;
    const year = listSeasons().find(s => s.id === boardById(activeBoard)?.seasonId)?.year;
    const label = boardById(activeBoard)?.label ?? '';
    const boardLabel = boardById(activeBoard)?.seasonId === season ? label : `${label} ${year ?? ''}`.trim();

    // The take and the position are the board's, so offered only where it may be changed.
    const mayChange = !!activeBoard && mayPlace(activeBoard);

    const cycleBoard = (dir) => {
        const ids = cardBoards(boardList, boards, playerId, season).map(b => b.id);
        const i = ids.indexOf(activeBoard);
        setActiveBoard(ids[(i + dir + ids.length) % ids.length]);
    };

    return (
        <ScoutingControls
            key={activeBoard}
            variant="modal"
            readOnly
            player={resolved}
            entry={entryFor(resolved.name, resolved)}
            allVoiceNotes={allVoiceNotes}
            onClose={onClose}
            boardLabel={boardLabel}
            onPrevBoard={() => cycleBoard(-1)}
            onNextBoard={() => cycleBoard(1)}
            onEntryChange={editsOpinions && mayChange ? saveEntry : undefined}
            // Position is the board's opinion wherever the card was opened.
            onBoardPosition={mayChange ? position => saveEntry({ position }) : undefined}
            remarks={remarks}
            seasons={listSeasons()}
            onAddRemark={playerId ? handleAddRemark : undefined}
            onRemoveRemark={playerId ? handleRemoveRemark : undefined}
        />
    );
}
