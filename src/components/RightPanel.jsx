import React, { useEffect, useRef } from 'react';
import PlayerCard from './PlayerCard';
import { getSessionTeam } from '../utils/appSettings';
import { isDraftPick, lastDraftPick } from '../utils/draftPhase';

const RightPanel = ({ draftedPlayers, currentPick, onInfoOpen, onSwap, onKeep }) => {
    const scrollRef = useRef(null);
    const currentPickRef = useRef(null);

    // Auto-scroll to current pick — scoped to this panel's own scroll
    // container. scrollIntoView() walks up and scrolls EVERY scrollable
    // ancestor into view, which was force-scrolling the left panel and
    // center board too; scrollTo() on scrollRef only touches this list.
    useEffect(() => {
        const container = scrollRef.current;
        const el = currentPickRef.current;
        if (container && el) {
            // getBoundingClientRect deltas, not offsetTop — offsetTop is
            // relative to the nearest positioned ancestor, which may not be
            // this container (there's an unpositioned .tracker-list wrapper
            // in between), so it can't be trusted to compute a clean offset.
            const containerRect = container.getBoundingClientRect();
            const elRect = el.getBoundingClientRect();
            const delta = (elRect.top + elRect.height / 2) - (containerRect.top + containerRect.height / 2);
            container.scrollTo({ top: container.scrollTop + delta, behavior: 'smooth' });
        }
    }, [currentPick]);

    const renderPickCard = (p) => {
        const isCurrent = p.overall === currentPick;
        // Two players on one number are both shown, and one of them is kept. No swap
        // while it lasts: it would put one player there twice.
        const holders = draftedPlayers.filter(dp => dp.pickNumber === p.overall && isDraftPick(dp));
        if (holders.length > 1) {
            return (
                <div key={p.overall} className="tracker-twice" ref={isCurrent ? currentPickRef : null}>
                    {holders.map((holder, nth) => (
                        <div key={`${holder.playerId ?? holder.name}-${nth}`} className="tracker-pick">
                            <PlayerCard
                                player={holder}
                                team={holder.team || '-'}
                                displayPick={p.overall}
                                isBest={false}
                                noStrikethrough={true}
                                onClick={onInfoOpen}
                                onInfoOpen={onInfoOpen}
                                alwaysClickable
                            />
                            {onKeep && (
                                <button type="button" className="ap-link" onClick={() => onKeep(p.overall, holder.playerId)}>Keep this one</button>
                            )}
                        </div>
                    ))}
                </div>
            );
        }
        let player = draftedPlayers.find(dp => dp.pickNumber === p.overall);
        if (!player) {
            player = { name: "", position: "", overallRank: "", drafted: false };
        }

        return (
            <div key={p.overall} className="tracker-pick" ref={isCurrent ? currentPickRef : null}>
                <PlayerCard
                    player={player}
                    team={p.team}
                    displayPick={p.overall}
                    isBest={false}
                    noStrikethrough={true}
                    isCurrent={isCurrent}
                    // A pick in the tracker is a player like any other: a
                    // click should tell you who he is. These were inert.
                    onClick={player.name ? onInfoOpen : undefined}
                    onInfoOpen={player.name ? onInfoOpen : undefined}
                    alwaysClickable
                />
                {onSwap && draftedPlayers.some(dp => dp.pickNumber === p.overall && isDraftPick(dp)) && (
                    <button
                        type="button"
                        className="pick-swap"
                        aria-label={`Swap the player at pick ${p.overall}`}
                        title="Swap the player at this pick"
                        onClick={() => onSwap(p.overall)}
                    >⇄</button>
                )}
            </div>
        );
    };

    const displayPicks = Array.from({ length: lastDraftPick() }, (_, i) => {
        const overall = i + 1;
        const player = draftedPlayers.find(dp => dp.pickNumber === overall);
        return {
            overall,
            // The player already knows who took him — the board shows it on
            // his card. This threw that away and printed a dash for every
            // pick that was not ours, so the tracker claimed not to know
            // something sitting a few pixels to the left. "KC" was hardcoded
            // here too, which is wrong for anybody whose offseason this is
            // not; the session team is the app's answer to that.
            team: player?.team || (player?.draftedByUs ? getSessionTeam() : "-"),
            player,
        };
    });

    return (
        <div className="side-panel right-panel">
            <h3 className="panel-title">Picks</h3>

            <div className="panel-content scroll-container" ref={scrollRef}>
                <div className="tracker-list">
                    {displayPicks.map(renderPickCard)}
                </div>
            </div>
        </div>
    );
};

export default RightPanel;
