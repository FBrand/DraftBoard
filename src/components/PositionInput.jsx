import React, { useId, useState } from 'react';
import { flushSync } from 'react-dom';
import { knownPositions } from '../utils/playerRegistry';

/** A position is free text: what players already play is only suggested. */
export default function PositionInput(props) {
    const id = useId();
    // Read, and drawn, only for the field in use: a list of players has hundreds.
    const [positions, setPositions] = useState(null);
    // The browser's own list; asked to open on focus, which it may refuse.
    const open = (input) => {
        if (input.readOnly) return;
        flushSync(() => setPositions(knownPositions()));
        try { input.showPicker?.(); } catch { /* not without a click or a key */ }
    };
    return (
        <>
            <input {...props} list={id} autoComplete="off"
                onFocus={e => open(e.target)} onClick={e => open(e.target)} />
            {positions && (
                <datalist id={id}>
                    {positions.map(p => <option key={p} value={p} />)}
                </datalist>
            )}
        </>
    );
}
