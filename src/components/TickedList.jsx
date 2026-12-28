import React from 'react';

/** Everything one tick stands for, each on its own line. */
export default function TickedList({ lines }) {
    return (
        <ul style={{ maxHeight: '9em', overflowY: 'auto', margin: '0.25rem 0 0.5rem', textAlign: 'left' }}>
            {lines.map((line, i) => <li key={i}>{line}</li>)}
        </ul>
    );
}
