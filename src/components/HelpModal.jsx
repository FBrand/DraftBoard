import React, { useEffect, useRef, useState } from 'react';
import useEscapeKey from '../hooks/useEscapeKey';
import { render } from '../utils/renderGuide';
import { helpTabs } from '../utils/helpDoc';
import { onAuthChange } from '../utils/auth';
import { canSignIn } from '../utils/session';
import { amAdmin } from '../utils/people';

/**
 * The user guide, shown inside the app, a tab for each phase.
 *
 * The guide is `public/USER_GUIDE.md`, one file for every reader; utils/helpDoc
 * says what of it is shown to whom. It is fetched rather than imported so that
 * correcting a sentence does not mean rebuilding the app. The renderer
 * (utils/renderGuide) handles only the Markdown the guide uses.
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

/** `tab` is the one asked for, or empty while the help is closed. */
export default function HelpModal({ tab, onTab, onClose }) {
    const isOpen = !!tab;
    const [state, setState] = useState({ status: 'loading', text: '' });
    const [user, setUser] = useState(null);
    useEffect(() => onAuthChange(setUser), []);
    // Asked, not read: the list of admins may not be loaded on this screen.
    const [admin, setAdmin] = useState(false);
    useEffect(() => { if (isOpen) amAdmin().then(setAdmin).catch(() => {}); }, [isOpen, user]);
    // "Show expert help", for a reader who is not signed in as one.
    const [revealed, setRevealed] = useState(false);
    // A new object at every click, so that the same link scrolls again.
    const [anchor, setAnchor] = useState(null);
    const close = useRef(null);
    const body = useRef(null);

    const shut = () => { setRevealed(false); setAnchor(null); onClose(); };
    useEscapeKey(shut, isOpen);

    useEffect(() => {
        if (!isOpen) return;
        let cancelled = false;
        loadGuide().then(next => { if (!cancelled) setState(next); });
        return () => { cancelled = true; };
    }, [isOpen]);

    // The focus comes in with the window and goes back where it was.
    useEffect(() => {
        if (!isOpen) return undefined;
        const before = document.activeElement;
        close.current?.focus();
        return () => before?.focus?.();
    }, [isOpen]);

    const signIn = canSignIn();
    const expert = !!user?.isAllowed;
    const reader = { signIn, expert: expert || (signIn && revealed), admin: expert && admin };
    const tabs = state.status === 'ready' ? helpTabs(state.text, reader) : [];
    const shown = tabs.find(t => t.id === tab) ?? tabs[0];

    // A tab starts at its top; a link into one scrolls to its heading.
    useEffect(() => {
        if (!isOpen || !body.current) return;
        const target = anchor?.id && body.current.querySelector(`#help-${anchor.id}`);
        if (target) target.scrollIntoView();
        else body.current.scrollTop = 0;
    }, [isOpen, shown?.id, anchor, state.status, revealed]);

    if (!isOpen) return null;

    const follow = (id) => {
        if (id === 'expert-help') { setRevealed(true); return; }
        const holder = tabs.find(t => t.anchors.includes(id));
        if (!holder) return;
        setAnchor({ id: id === holder.id ? null : id });
        onTab(holder.id);
    };
    const choose = (id) => { setAnchor(null); onTab(id); };

    return (
        <div className="modal-overlay help-overlay" onClick={shut}>
            <div className="modal-content help-modal" role="dialog" aria-modal="true" aria-label="Help"
                onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h2>Help</h2>
                    <button ref={close} className="close-button" onClick={shut}>&times;</button>
                </div>

                <div className="help-pages">
                    <nav className="help-nav" aria-label="Help topics">
                        {tabs.map(t => (
                            <button type="button" key={t.id} aria-current={t.id === shown?.id ? 'page' : undefined}
                                onClick={() => choose(t.id)}>{t.title}</button>
                        ))}
                    </nav>
                    <select className="header-select help-select" aria-label="Help topic" value={shown?.id ?? ''}
                        onChange={e => choose(e.target.value)}>
                        {tabs.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
                    </select>

                    <div className="help-body" ref={body}>
                        {state.status === 'loading' && <p>Loading…</p>}
                        {state.status === 'error' && <p>The help could not be loaded. Reload the page to try again.</p>}
                        {shown && <h1>{shown.title}</h1>}
                        {shown && render(shown.body, { onLink: follow })}
                    </div>
                </div>

                <div className="modal-actions">
                    <div style={{ flex: 1 }} />
                    <button type="button" className="action-button primary" onClick={shut}>Close</button>
                </div>
            </div>
        </div>
    );
}
