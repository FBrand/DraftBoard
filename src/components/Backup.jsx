import React, { useEffect, useState } from 'react';
import { NO_BACKUP, backupState, canBackUp, followBackup, inDatabase, notNow } from '../utils/backup';
import { askToKeep, keptByBrowser } from '../utils/appStorage';
import useEscapeKey from '../hooks/useEscapeKey';
import { leaveFileData, fileData } from '../utils/backupFile';

const day = time => new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** Says that the published data on screen is a file's, and leads back. */
export function FileData() {
    const [shown, setShown] = useState(fileData);
    useEffect(() => {
        const timer = setInterval(() => setShown(fileData()), 5_000);
        return () => clearInterval(timer);
    }, []);
    if (!shown) return null;
    return (
        <div className="sync-status backup-due" role="status">
            <span className="sync-dot" aria-hidden="true" />
            <span className="sync-label">
                Showing the data from your file of {day(shown.at)}{shown.live ? '. The current data can be read again' : ''}
            </span>
            <button type="button" className="ap-link" onClick={() => leaveFileData().then(() => window.location.reload())}>Back to live</button>
        </div>
    );
}

/** The line that says there is work only this browser holds. */
export function BackupReminder({ onOpen }) {
    const [state, setState] = useState(() => backupState());
    useEffect(() => {
        const again = () => setState(backupState());
        const stop = followBackup(again);
        // A day passes without anything changing.
        const timer = setInterval(again, 60_000);
        return () => { stop(); clearInterval(timer); };
    }, []);

    if (!state.due) return null;
    return (
        <div className="sync-status backup-due" role="status">
            <span className="sync-dot" aria-hidden="true" />
            <span className="sync-label">Not backed up: changes since {day(state.due)}</span>
            <button type="button" className="ap-link" onClick={onOpen}>Back up</button>
            <button type="button" className="ap-link" onClick={notNow}>Not now</button>
        </div>
    );
}

const PROMISE = {
    granted: 'The browser has agreed not to delete this data by itself.',
    open: 'The browser may delete this data. A backup is your copy.',
    refused: 'The browser may delete this data. A backup is your copy. The browser said no.',
    unsupported: 'This browser cannot promise to keep this data. A backup is your copy.',
};

// For somebody signed in "this" is only what has not gone to the database.
const PROMISE_IN_DATABASE = {
    granted: 'The browser has agreed not to delete that by itself.',
    open: 'The browser may delete that.',
    refused: 'The browser may delete that. The browser said no.',
    unsupported: 'This browser cannot promise to keep that.',
};

export function BackupDialog({ onDownload, onClose }) {
    const database = inDatabase();
    const [kept, setKept] = useState(null);
    const [{ at }, setState] = useState(() => backupState());
    useEffect(() => { keptByBrowser().then(setKept); }, []);
    useEffect(() => followBackup(() => setState(backupState())), []);
    useEscapeKey(onClose);

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-content backup-dialog" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h2>Backup</h2>
                    <button type="button" className="close-button" onClick={onClose}>×</button>
                </div>
                <div className="backup-body">
                    {!canBackUp() && <div role="alert">{NO_BACKUP}</div>}
                    {database && <div>Your boards, roster, free agency and remarks are saved in the database. Only in this browser: your own draft, your view settings and changes not sent yet.</div>}
                    {kept && <div>{(database ? PROMISE_IN_DATABASE : PROMISE)[kept]}</div>}
                    {(kept === 'open' || kept === 'refused') && (
                        <div>
                            <button type="button" className="action-pill" onClick={() => askToKeep().then(setKept)}>
                                Ask the browser to keep it
                            </button>
                        </div>
                    )}
                    <div>{at ? `Last download started ${day(at)}. Check that the file is there.` : 'No backup downloaded from this browser yet.'}</div>
                    {database && <div>The file holds the data you can see, the e-mail addresses of invited experts among it. Other experts’ private boards are not in it: each backs up their own.</div>}
                    <div className="backup-note">
                        {database
                            ? 'Clearing site data deletes only what is in this browser. On another device or in the home-screen app, sign in and your work is there; your own draft is not.'
                            : 'Clearing site data deletes everything, and on Safari so may 7 days of use without a visit. An app added to the home screen is spared that, but on an iPhone or iPad it starts empty: download a backup first and import it there.'}
                    </div>
                </div>
                <div className="modal-actions">
                    <button type="button" className="action-button secondary" onClick={onClose}>Close</button>
                    <button type="button" className="action-button primary" onClick={onDownload} disabled={!canBackUp()}>Download backup</button>
                </div>
            </div>
        </div>
    );
}
