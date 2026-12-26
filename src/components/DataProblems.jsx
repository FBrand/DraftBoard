import React, { useEffect, useState } from 'react';
import useEscapeKey from '../hooks/useEscapeKey';

/** What is wrong in the data this app was given, file and line, for whoever keeps it. */
export default function DataProblems({ report, isOpen, onClose }) {
    const [list, setList] = useState(null);
    useEscapeKey(onClose, isOpen);

    useEffect(() => {
        if (!isOpen) return undefined;
        let left = false;
        report.list().then((found) => { if (!left) setList(found); });
        return () => { left = true; };
    }, [isOpen, report]);

    if (!isOpen) return null;

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-content app-settings" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h2>Data problems</h2>
                    <button className="close-button" onClick={onClose} aria-label="Close">&times;</button>
                </div>
                <div className="settings-body">
                    {!list ? <p className="expert-empty">Looking…</p>
                        : !list.length ? <p className="expert-empty">None found.</p>
                            : (
                                <ul className="data-problems">
                                    {list.map((p, i) => (
                                        // The list does not change while it is open.
                                        <li key={i}>
                                            {p.file && <strong>{p.file}{p.line ? `, line ${p.line}` : ''}: </strong>}
                                            {p.text}
                                        </li>
                                    ))}
                                </ul>
                            )}
                </div>
            </div>
        </div>
    );
}
