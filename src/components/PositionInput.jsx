import React, { useId, useState } from 'react';
import { knownPositions } from '../utils/playerRegistry';

// The browser's own list; asked to open on focus, which it may refuse.
const open = (input) => {
    try { if (!input.readOnly) input.showPicker?.(); } catch { /* not without a click or a key */ }
};

/** A position is free text: what players already play is only suggested. */
export default function PositionInput(props) {
    const id = useId();
    const [positions] = useState(knownPositions);
    return (
        <>
            <input {...props} list={id} autoComplete="off"
                onFocus={e => open(e.target)} onClick={e => open(e.target)} />
            <datalist id={id}>
                {positions.map(p => <option key={p} value={p} />)}
            </datalist>
        </>
    );
}
