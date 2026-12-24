import React, { useState } from 'react';
import {
    OFFENSE_SPOTS, DEFENSE_SPOTS, defaultLineup, DEFAULT_GROUPS, canonicalPosition, SPECIAL,
} from '../utils/positionTaxonomy';

/** Names against depth-chart spots, one table for each side of the ball. */
export default function LineupMatrix({ table, onChange }) {
    return (
        <>
            <Side title="Offense" spots={OFFENSE_SPOTS} other={DEFENSE_SPOTS} table={table} onChange={onChange} />
            <Side title="Defense" spots={DEFENSE_SPOTS} other={OFFENSE_SPOTS} table={table} onChange={onChange} />
        </>
    );
}

function Side({ title, spots, other, table, onChange }) {
    const [added, setAdded] = useState('');
    const [refused, setRefused] = useState(null);
    const shipped = defaultLineup(DEFAULT_GROUPS);
    // A name sits on the side it ships on; one somebody added, where it is
    // ticked, or on both until it is.
    const names = Object.keys(table).filter((name) => {
        const home = shipped[name] ?? table[name];
        return !home.length || !home.every(spot => other.includes(spot));
    });

    const toggle = (name, spot) => {
        const held = table[name];
        onChange({ ...table, [name]: held.includes(spot) ? held.filter(s => s !== spot) : [...held, spot] });
    };
    const add = () => {
        const name = added.trim().toUpperCase();
        if (!name) return;
        // Placement looks a name up under what it is filed as, so ticks on an
        // alias would be read by nothing.
        const filed = canonicalPosition(name);
        if (SPECIAL.has(filed)) {
            setRefused(`${name} is special teams, which have no table.`);
            return;
        }
        if (filed !== name) {
            setRefused(filed ? `${name} is filed under ${filed}.` : `${name} is not a position.`);
            return;
        }
        if (!table[name]) onChange({ ...table, [name]: [] });
        setRefused(null);
        setAdded('');
    };
    const remove = (name) => onChange(Object.fromEntries(Object.entries(table).filter(([key]) => key !== name)));

    const empty = spots.filter(spot => !names.some(name => table[name].includes(spot)));
    const idle = names.filter(name => !table[name].length);

    return (
        <div className="lineup">
            <div className="lineup-scroll">
                <table className="lineup-table">
                    <thead>
                        <tr>
                            <th>{title}</th>
                            {spots.map(spot => <th key={spot}>{spot}</th>)}
                        </tr>
                    </thead>
                    <tbody>
                        {names.map(name => (
                            <tr key={name}>
                                <th scope="row">
                                    {name}
                                    {!shipped[name] && (
                                        <button type="button" className="ap-link lineup-remove"
                                            aria-label={`Remove ${name}`} onClick={() => remove(name)}>×</button>
                                    )}
                                </th>
                                {spots.map(spot => (
                                    <td key={spot}>
                                        <input type="checkbox" aria-label={`${name} at ${spot}`}
                                            checked={table[name].includes(spot)} onChange={() => toggle(name, spot)} />
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <div className="lineup-add">
                <input type="text" className="text-input" value={added} placeholder="Another name"
                    onChange={e => setAdded(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
                <button type="button" className="ap-link" onClick={add} disabled={!added.trim()}>Add</button>
            </div>
            {refused && <span className="settings-hint lineup-warning">{refused}</span>}
            {empty.length > 0 && <span className="settings-hint lineup-warning">No name can stand at {empty.join(', ')}.</span>}
            {idle.length > 0 && <span className="settings-hint lineup-warning">{idle.join(', ')} can stand nowhere.</span>}
        </div>
    );
}
