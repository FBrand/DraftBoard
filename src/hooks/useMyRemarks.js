import { useEffect, useMemo } from 'react';
import useStoreChanges from './useStoreChanges';
import { myVoice, remarksFor, addRemark, removeRemark, openEvaluations, remarkPaths } from '../utils/evaluations';
import { currentSeason } from '../utils/seasons';

/** What this person has written about the player selected, and writing more. */
export default function useMyRemarks(selectedId) {
    // Mine, not the board's. What is shown here while building a board is
    // what THIS analyst has written; everybody else's is on the player card,
    // grouped by author, which is what SPEC.md asks for.
    const ownerId = myVoice();
    const selectedRemarksChanged = useStoreChanges(remarkPaths(selectedId));
    // A player's remarks are loaded when somebody asks for him; their arrival,
    // and every change to them, draws the card again.
    useEffect(() => {
        if (selectedId) openEvaluations([selectedId]);
    }, [selectedId]);

    const remarks = useMemo(
        () => (ownerId && selectedId ? remarksFor(ownerId, selectedId) : []),
        // The count stands for what is in the store.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [ownerId, selectedId, selectedRemarksChanged],
    );

    const add = (kind, text) => {
        if (!ownerId || !selectedId) return;
        // Stamped with the CURRENT season, not the board's: a note written
        // today is a note from today, even while an old board is on screen.
        addRemark(ownerId, selectedId, kind, text, currentSeason()?.id ?? null);
    };

    const remove = (remarkId) => {
        if (ownerId && selectedId) removeRemark(ownerId, selectedId, remarkId);
    };

    return { ownerId, remarks, addRemark: add, removeRemark: remove };
}
