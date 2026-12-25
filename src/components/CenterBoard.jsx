import React from 'react';
import useIsMobile from '../hooks/useIsMobile';
import BoardZoom from './BoardZoom';
import PlayerCard from './PlayerCard';
import { tierKey } from '../utils/boardRanking';
import { gridLayout, roundOf, UNRANKED_ROUND } from '../utils/grouping';
import { DndContext, DragOverlay, MouseSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core';
import { DraggableCard, DroppableCell } from './BoardDnd';
import { playerKey } from '../utils/playerKey';

// Generalized board-grid primitive: position columns x round/tier rows,
// derived purely from `players`' own position/group/drafted fields. Reused
// across Draft (onAction = draft the player), UDFA (onAction = sign them),
// and Scouting (onAction = open tag/rank/notes controls) — see
// /home/dev/.claude/plans/structured-growing-cat.md.
/**
 * `editable` turns the grid into something an analyst can rearrange: cards
 * become draggable and tier rows become drop targets, and `onPlace(player,
 * tier)` is called with the row a card was dropped on.
 *
 * Off by default. During a live draft the board must not move under a
 * mis-click, and a card there is a thing you press to draft somebody.
 */
const CenterBoard = ({ players, onAction, columnOrder = [], isFocusMode = false, alwaysClickable = false, hideDraftedStyle = false, onInfoOpen, tagFor, editable = false, onPlace, takenTest, showTaken = false }) => {
    // What counts as GONE depends on the board you are looking at.
    //
    // The draft board asks "was he drafted", and a player who went undrafted
    // was not — even once somebody signs him, which sets the same flag. So on
    // that board a UDFA is still available, because in draft terms he is.
    // The UDFA board asks "is he still unsigned", where that same signing does
    // take him off the list. One predicate, supplied by the caller.
    const isTaken = takenTest ?? ((pl) => !!pl.drafted);
    // The board is wide by design; a phone may shrink it to see more of it.
    const isMobile = useIsMobile();
    const [zoom, setZoom] = React.useState(1);
    const [dragging, setDragging] = React.useState(null);
    const sensors = useSensors(
        // Same activation as the roster grid: 8px of movement, so a click to
        // open a card is never mistaken for the start of a drag.
        useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
        useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    );

    const handleDragEnd = ({ active, over }) => {
        setDragging(null);
        if (!over || !onPlace) return;
        const player = active.data.current?.player;
        const target = over.data.current;
        if (!player || !target?.tier) return;

        // Dropped ON a card: he goes above that man, adopting his tier and
        // column. Dropped on the cell itself: tier and column only.
        const before = target.player && playerKey(target.player) !== playerKey(player) ? target.player : null;

        const samePlace = player.round === target.tier.round && player.tier === target.tier.tier;
        const samePosition = !target.position
            || player.position.split('.', 1)[0] === target.position;
        if (samePlace && samePosition && !before) return;

        onPlace(player, { ...target.tier, position: target.position, before });
    };
    const { positions, rows, rounds, visiblePlayers, bestAvailable } =
        gridLayout(players, { columnOrder, isTaken, showTaken, isFocusMode });

    const grid = (
        <div className="center-board-container" style={{ '--pos-count': positions.length }}>
            {isMobile && <BoardZoom zoom={zoom} onZoom={setZoom} />}
            <div className="board-grid" style={{ zoom }}>
                {/* Header Row */}
                <div 
                    className="header-cell round-header-label" 
                    style={{ position: 'sticky', top: 0, left: 0, zIndex: 100 }}
                >
                    RD
                </div>
                {positions.map((pos) => (
                    <div
                        key={pos}
                        className="header-cell"
                        style={{ position: 'sticky', top: 0, zIndex: 90 }}
                    >
                        <h3>{pos}</h3>
                    </div>
                ))}

                {/* Round Sidebar Labels (Sticky Left + Span Rows) */}
                {rounds.map(rc => (
                    <div
                        key={rc.round}
                        className={`round-sidebar-label round-${rc.round}`}
                        style={{
                            gridRow: `${rc.start} / span ${rc.span}`,
                            gridColumn: 1,
                            position: 'sticky',
                            left: 0,
                            zIndex: 80
                        }}
                    >
                        {rc.round === UNRANKED_ROUND ? 'UR' : rc.round < 8 ? rc.round : ''}
                    </div>
                ))}

                {/* Group Rows */}
                {rows.map((group, groupIdx) => {
                    const isLastInRound = groupIdx === rows.length - 1 ||
                        roundOf(rows[groupIdx + 1]) !== roundOf(group);

                    return (
                        <div key={group.key} className={`board-row ${isLastInRound ? 'round-row-end' : 'subgroup-row-end'}`}>
                            {positions.map(pos => {
                                const roundPlayers = visiblePlayers.filter(p => p.position.split('.', 1)[0] === pos && tierKey(p.round, p.tier) === group.key);

                                return (
                                    <DroppableCell
                                        key={pos}
                                        id={`cell-${group.key}-${pos}`}
                                        // Both axes: a cell is a tier AND a
                                        // position, and dropping into another
                                        // column is how you correct a player
                                        // somebody filed under the wrong one.
                                        data={{ tier: { round: group.round, tier: group.tier }, position: pos }}
                                        disabled={!editable}
                                        className="slot-cell"
                                    >
                                        {roundPlayers.map(player => {
                                            const isBest = !!bestAvailable[pos] && playerKey(bestAvailable[pos]) === playerKey(player);
                                            // Not taken by THIS board's rule
                                            // renders as plainly available —
                                            // undimmed, no pick label, and
                                            // clickable.
                                            const shown = isTaken(player) ? player : { ...player, drafted: false };
                                            const card = (
                                                <PlayerCard
                                                    player={shown}
                                                    isBest={isBest}
                                                    onClick={onAction}
                                                    slim={true}
                                                    alwaysClickable={alwaysClickable}
                                                    hideDraftedStyle={hideDraftedStyle}
                                                    onInfoOpen={onInfoOpen}
                                                    tag={tagFor?.(player.name, player)}
                                                />
                                            );
                                            return (
                                                <DraggableCard
                                                    key={playerKey(player)}
                                                    id={`card-${playerKey(player)}`}
                                                    data={{
                                                        player,
                                                        tier: { round: group.round, tier: group.tier },
                                                        position: pos,
                                                    }}
                                                    disabled={!editable}
                                                >{card}</DraggableCard>
                                            );
                                        })}
                                    </DroppableCell>
                                );
                            })}
                        </div>
                    );
                })}
            </div>
        </div>
    );

    // No DndContext unless the board is editable: it installs document-level
    // listeners and an auto-scroller, which a board nobody is rearranging has
    // no use for.
    if (!editable) return grid;

    return (
        <DndContext
            sensors={sensors}
            onDragStart={({ active }) => setDragging(active.data.current?.player ?? null)}
            onDragEnd={handleDragEnd}
            onDragCancel={() => setDragging(null)}
        >
            {grid}
            <DragOverlay dropAnimation={null}>
                {dragging && (
                    <div className="board-drag-overlay">
                        <PlayerCard player={dragging} slim alwaysClickable hideDraftedStyle />
                    </div>
                )}
            </DragOverlay>
        </DndContext>
    );
};

export default React.memo(CenterBoard);
