import React, { useEffect, useRef, useState } from 'react';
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

// An iPad calls itself a Mac: only touch gives it away.
const iOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Where this browser holds the only copy: what may happen to it, and what helps. */
function OnlyHere() {
    // 'granted', 'open', 'refused' or 'unsupported'; null while it is asked.
    const [kept, setKept] = useState(null);
    useEffect(() => { keptByBrowser().then(setKept); }, []);
    return (
        <>
            <div>All your data lives in this browser only. The browser might delete it without warning.</div>
            <div>Allowing permanent storage, or adding the app to your home screen or desktop, reduces that risk. A backup file lets you restore your data.</div>
            {(kept === 'open' || kept === 'refused') && (
                <div>
                    <button type="button" className="action-pill" onClick={() => askToKeep().then(setKept)}>Allow permanent storage</button>
                    {kept === 'refused' && ' The browser said no.'}
                </div>
            )}
            {kept === 'granted' && <div>Permanent storage is allowed.</div>}
            {iOS() && <div>The home screen app starts empty. Download a backup first and import it there.</div>}
        </>
    );
}

export function BackupDialog({ onDownload, onImport, onClose }) {
    const database = inDatabase();
    const [{ at }, setState] = useState(() => backupState());
    const file = useRef(null);
    useEffect(() => followBackup(() => setState(backupState())), []);
    useEscapeKey(onClose);

    // Closed at once, so that nothing of the import opens on top of this.
    const chosen = (e) => { onImport(e); onClose(); };

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-content backup-dialog" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h2>Backup</h2>
                    <button type="button" className="close-button" onClick={onClose}>×</button>
                </div>
                <div className="backup-body">
                    {!canBackUp() && <div role="alert">{NO_BACKUP}</div>}
                    {database ? (
                        <>
                            <div>Save a copy of the database content you see as a file.</div>
                            <div>The file includes the invited experts’ e-mail addresses, but not other experts’ private boards.</div>
                        </>
                    ) : <OnlyHere />}
                    <div>{at ? `Last download: ${day(at)}` : 'No backup downloaded yet.'}</div>
                </div>
                <div className="modal-actions">
                    <input type="file" accept=".json" ref={file} onChange={chosen} hidden />
                    <button type="button" className="action-button secondary" onClick={() => file.current.click()}>Import backup</button>
                    <button type="button" className="action-button primary" onClick={onDownload} disabled={!canBackUp()}>Download backup</button>
                    <button type="button" className="action-button secondary" onClick={onClose}>Close</button>
                </div>
            </div>
        </div>
    );
}
