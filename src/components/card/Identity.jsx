import React, { useState } from 'react';
import PositionInput from '../PositionInput';
import MergeDuplicate from '../MergeDuplicate';
import { twinOf } from '../../utils/matchPlayer';
import { rename as renamePlayer } from '../../utils/playerRegistry';

/**
 * Who the card is about, the form that corrects it, and the close button. A
 * name taken down live on air is often a guess, so it can be put right.
 */
export default function Identity({ player, playerId, boardLabel, readOnly, position: shown, school: shownSchool, prospect, canEdit, editing, setEditing, onPlayerSave, onBoardPosition, onClose }) {
    const [base, setBase] = useState({ name: player.name ?? '', position: '', school: '' });
    const [baseError, setBaseError] = useState('');

    // The name is the identity key everywhere in this app, so a rename is a
    // migration, not a field write — the caller moves the board entries and
    // matrix scores across and reports back anything that blocks it.
    const saveBase = () => {
        const name = base.name.trim();
        if (!name) return setBaseError('A player needs a name.');
        const patch = {
            name,
            position: base.position.trim().toUpperCase(),
            school: base.school.trim(),
        };

        if (onPlayerSave) {
            const error = onPlayerSave({ previous: player, ...patch });
            if (error) return setBaseError(error);
        } else {
            // Outside Scouting there is no board to migrate: entries are keyed
            // by the registry id, which a rename does not change, so they
            // follow on their own.
            const { position, ...facts } = patch;
            const twin = playerId && twinOf(playerId, { ...facts, position: prospect ? undefined : position });
            if (twin) return setBaseError(`Another ${twin.name} with that position, school and draft year already exists.`);
            if (playerId) renamePlayer(playerId, facts);
            if (position && position !== shown) {
                if (prospect) onBoardPosition?.(position);
                else if (playerId) renamePlayer(playerId, { position });
            }
        }
        setBaseError('');
        setEditing(false);
    };

    return (
        <>
            <div className="scouting-controls-header">
                {editing ? (
                    <div className="scouting-base-edit">
                        <input className="text-input" value={base.name} autoFocus
                            aria-label="Name"
                            onChange={e => setBase(b => ({ ...b, name: e.target.value }))} />
                        {/* Position is this board's opinion of him — name and
                            school are facts and change everywhere. */}
                        <PositionInput className="text-input" value={base.position}
                            disabled={readOnly && !onBoardPosition && (prospect || !!onPlayerSave)}
                            aria-label="Position on this board"
                            title={`Position on ${boardLabel || 'this board'} — other analysts keep theirs`}
                            placeholder="Position (this board)"
                            onChange={e => setBase(b => ({ ...b, position: e.target.value }))} />
                        <input className="text-input" value={base.school}
                            aria-label="School"
                            onChange={e => setBase(b => ({ ...b, school: e.target.value }))} />
                        <button type="button" className="ap-link" onClick={saveBase}>Save</button>
                        <button type="button" className="ap-link" onClick={() => {
                            setBase({ name: player.name, position: shown, school: shownSchool });
                            setBaseError('');
                            setEditing(false);
                        }}>Cancel</button>
                    </div>
                ) : (
                    // Name on its own line, the rest of the identity under it.
                    // Strung out on one row it read as a run-on: a name, a
                    // dash, a position, a school and a pencil all competing.
                    <div className="scouting-controls-identity">
                        <strong className="scouting-controls-name">{player.name}</strong>
                        <div className="scouting-controls-meta">
                            {shown && <span className="scouting-controls-pos">{shown}</span>}
                            {shownSchool && <span className="scouting-controls-school">{shownSchool}</span>}
                        </div>
                    </div>
                )}
                <div className="scouting-header-actions">
                    {canEdit && !editing && (
                        <button type="button" className="scouting-edit-btn"
                            title={readOnly ? 'Edit this player\u2019s details and evaluation' : 'Edit name, position and school'}
                            aria-label="Edit name, position and school"
                            onClick={() => {
                                setBase({ name: player.name, position: shown, school: shownSchool });
                                setEditing(true);
                            }}>✎</button>
                    )}
                    <button className="close-btn" onClick={onClose}>&times;</button>
                </div>
            </div>
            {baseError && <div className="scouting-base-error">{baseError}</div>}
            {editing && playerId && <MergeDuplicate playerId={playerId} />}
        </>
    );
}
