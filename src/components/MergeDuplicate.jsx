import { useEffect, useState } from 'react';
import { ensureAllPlayers } from '../utils/seasonPlayers';
import { ConfirmDialog } from './Dialogs';
import { searchPlayers, merge } from '../utils/playerRegistry';

/**
 * Folds a second record for the same man into the one whose card is open.
 * A person decides; nothing here matches on its own.
 */
export default function MergeDuplicate({ playerId }) {
    const [term, setTerm] = useState('');
    const [other, setOther] = useState(null);
    // A duplicate may well be outside this season's pool.
    useEffect(() => { ensureAllPlayers().catch(() => {}); }, []);
    const found = (searchPlayers(term) ?? []).filter(p => p.id !== playerId);

    return (
        <div className="scouting-base-edit">
            <input className="text-input" value={term}
                aria-label="Fold a duplicate into this player"
                placeholder="Duplicate of this player? Type the other name"
                onChange={e => setTerm(e.target.value)} />
            {found.map(p => (
                <button type="button" key={p.id} className="ap-link" onClick={() => setOther(p)}>
                    {[p.name, p.position, p.school].filter(Boolean).join(' · ')}
                </button>
            ))}
            {other && (
                <ConfirmDialog
                    title={`Fold ${other.name} into this player?`}
                    message="His placements, roster slots and remarks will show here. This cannot be undone."
                    confirmLabel="Merge"
                    onCancel={() => setOther(null)}
                    onConfirm={async () => {
                        await merge(playerId, other.id);
                        // Pools are built at load, so the boards are rebuilt by one.
                        window.location.reload();
                    }}
                />
            )}
        </div>
    );
}
