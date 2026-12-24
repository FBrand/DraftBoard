import React, { useEffect, useState } from 'react';
import useEscapeKey from '../hooks/useEscapeKey';
import { render } from '../utils/renderGuide';

/**
 * The user guide, shown inside the app.
 *
 * The guide is `public/USER_GUIDE.md` — one file, read both here and on
 * GitHub, so there is no second copy to fall out of date with the first. It is
 * fetched rather than imported so that correcting a sentence does not mean
 * rebuilding the app.
 *
 * The renderer (utils/renderGuide) is deliberately small. Pulling in a Markdown library to
 * display one document we write ourselves would cost more than it returns:
 * this handles the subset the guide actually uses, and the guide is reviewed
 * alongside it.
 */

// The guide is a static file, so it is fetched once per page load and shared
// by every open of the modal — same reason the rankings files are cached in
// useBoardRankings.
let guidePromise = null;

function loadGuide() {
    if (guidePromise) return guidePromise;
    guidePromise = fetch(`${import.meta.env.BASE_URL}USER_GUIDE.md`)
        .then(res => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.text();
        })
        .then(text => ({ status: 'ready', text }))
        .catch(() => ({ status: 'error', text: '' }));
    return guidePromise;
}

export default function HelpModal({ isOpen, onClose }) {
    const [state, setState] = useState({ status: 'loading', text: '' });

    useEscapeKey(onClose, isOpen);

    useEffect(() => {
        if (!isOpen) return;
        let cancelled = false;
        loadGuide().then(next => { if (!cancelled) setState(next); });
        return () => { cancelled = true; };
    }, [isOpen]);

    if (!isOpen) return null;

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-content help-modal" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h2>User Guide</h2>
                    <button className="close-button" onClick={onClose}>&times;</button>
                </div>

                <div className="help-body">
                    {state.status === 'loading' && <p>Loading…</p>}
                    {state.status === 'error' && (
                        <p>
                            The guide could not be loaded. It lives in <code>USER_GUIDE.md</code>
                            {' '}alongside the app, and is readable there as plain text.
                        </p>
                    )}
                    {state.status === 'ready' && render(state.text)}
                </div>

                <div className="modal-actions">
                    <div style={{ flex: 1 }} />
                    <button type="button" className="action-button primary" onClick={onClose}>Close</button>
                </div>
            </div>
        </div>
    );
}
