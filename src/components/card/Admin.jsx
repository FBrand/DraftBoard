import React, { useState } from 'react';
import { whoHasWorkedOn } from '../../utils/playerWork';
import { open } from './fields';

/**
 * A player nobody has touched is a mistake to undo; one who has been placed,
 * tagged or written about is somebody's work, and only this board's part of it
 * can be cleared from here.
 */
export default function Admin({ player, remarks, commit, canClear, onRemoveRemark, onPlayerDelete }) {
    const [confirmRemove, setConfirmRemove] = useState(false);
    // Clearing wipes a placement, a tag and every remark for this board in one
    // press, and there is no undo on this card.
    const [confirmClear, setConfirmClear] = useState(false);
    const workedOn = whoHasWorkedOn(player);

    return (
        <div className="scouting-prospect-admin">
            {workedOn.length > 0 ? (
                <>
                    <span className="scouting-prospect-note">
                        Ranked or evaluated on {workedOn.join(', ')} — clear those first
                    </span>
                    {canClear && (confirmClear ? (
                        <div className="scouting-prospect-confirm">
                            <span className="scouting-prospect-note">
                                Clear this board&rsquo;s ranking, tag and {(remarks ?? []).length} remark{(remarks ?? []).length === 1 ? '' : 's'}?
                            </span>
                            <button type="button" className="ap-link" onClick={() => setConfirmClear(false)}>Keep</button>
                            <button type="button" className="scouting-prospect-remove"
                                onClick={() => {
                                    // Through commit, not onEntryChange: Scouting's panel
                                    // passes onChange instead, so calling the other one
                                    // directly did nothing at all there.
                                    commit({ round: null, tier: null, withinGroup: null, tag: null, cleared: true });
                                    // The remarks are the other half of it — leaving them
                                    // behind meant the player still could not be deleted.
                                    (remarks ?? []).filter(open).forEach(r => onRemoveRemark?.(r.id));
                                    setConfirmClear(false);
                                }}>Clear</button>
                        </div>
                    ) : (
                        <button type="button" className="scouting-prospect-remove"
                            title="Removes this board's ranking, tag and remarks for him, and nobody else's"
                            onClick={() => setConfirmClear(true)}>
                            Clear evaluations
                        </button>
                    ))}
                </>
            ) : confirmRemove ? (
                <>
                    <span className="scouting-prospect-note">Remove from every board?</span>
                    <div className="scouting-prospect-confirm">
                        <button type="button" className="ap-link" onClick={() => setConfirmRemove(false)}>Keep</button>
                        <button type="button" className="scouting-prospect-remove"
                            onClick={() => onPlayerDelete?.(player)}>Remove</button>
                    </div>
                </>
            ) : (
                <>
                    <span className="scouting-prospect-note">Base data</span>
                    <button type="button" className="scouting-prospect-remove"
                        onClick={() => setConfirmRemove(true)}>Remove player</button>
                </>
            )}
        </div>
    );
}
