import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import PlayerInfoModal from './PlayerInfoModal';

/** A candidate's player card, over whatever form is asking who is meant. */
export default function CandidateCard({ player, onClose }) {
    // Ahead of the form's own Escape, which would close both.
    useEffect(() => {
        const onKey = (e) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            onClose();
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [onClose]);

    // A click in the card must not reach the form's overlay, which closes on one.
    return createPortal(
        <div onClick={e => e.stopPropagation()}>
            <PlayerInfoModal player={player} onClose={onClose} />
        </div>,
        document.body,
    );
}
