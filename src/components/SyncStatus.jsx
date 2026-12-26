import React, { useEffect, useState } from 'react';
import { syncState, followSync, sendStranded, discardStranded, retryNow, discardRefused } from '../utils/sync';
import { ConfirmDialog } from './Dialogs';

/**
 * Whether your work has actually been saved.
 *
 * The app writes to memory first and to storage after, so the screen is always
 * instant and is sometimes ahead of the truth. That gap was invisible: a
 * refused write showed a message once and then nothing, and there was no way
 * to ask "am I saved?" — the only honest answer being a reload, which is the
 * one thing you must not do when a write has not landed.
 *
 * Four states, and only two of them say anything:
 *
 *   saved     nothing to say, so it says almost nothing
 *   saving    briefly, in passing
 *   retrying  N changes are on screen and not in storage, and it is trying
 *   failed    it has stopped trying — and THAT is where the export lives,
 *             because a session file is the one way to get the work off this
 *             machine without the backend being involved at all
 */
export default function SyncStatus({ onExport }) {
    const [sync, setSync] = useState(syncState);
    const [confirmingDiscard, setConfirmingDiscard] = useState(false);

    useEffect(() => followSync(setSync), []);

    if (sync.state === 'saved') return null;

    // Rejected and unsent are different sentences, and only one of them means
    // sit and wait. A write the store has JUDGED will be judged the same way
    // every time, so "retrying" is a lie about it — and the old model, which
    // kept both in one queue and merged both into reads, could not tell you
    // which you had.
    if (sync.state === 'stranded') {
        return (
            <div className="sync-status sync-status--failed" role="status">
                <span className="sync-dot" aria-hidden="true" />
                <span className="sync-label">
                    {sync.stranded} change{sync.stranded === 1 ? '' : 's'} from an earlier version never saved
                </span>
                <button type="button" className="ap-link" onClick={() => sendStranded()}>
                    Send them
                </button>
                <button type="button" className="ap-link" onClick={onExport}>Save to a file</button>
                <button type="button" className="ap-link" onClick={() => setConfirmingDiscard(true)}>
                    Discard them
                </button>
                {confirmingDiscard && (
                    <ConfirmDialog
                        title="Discard these changes?"
                        message="They were never saved to the database, and newer work may have replaced what they changed. This cannot be undone."
                        confirmLabel="Discard"
                        onConfirm={() => { discardStranded(); setConfirmingDiscard(false); }}
                        onCancel={() => setConfirmingDiscard(false)}
                    />
                )}
            </div>
        );
    }

    const refusedCount = sync.refused ?? 0;
    const label = sync.unsaved ? 'Changes are not being kept' : {
        saving: 'Saving…',
        retrying: `${sync.pending} unsaved — retrying`,
        failed: refusedCount
            ? `${refusedCount} change${refusedCount === 1 ? '' : 's'} the database refused`
            : `${sync.pending} unsaved — could not save`,
    }[sync.state];

    return (
        <div className={`sync-status sync-status--${sync.state}`} role="status">
            <span className="sync-dot" aria-hidden="true" />
            {/* The advice is the useful half. "Could not save" tells somebody
                to worry; "there is no room left, save to a file and clear old
                seasons" tells them what to do about it. */}
            <span className="sync-label" title={sync.advice ?? undefined}>{label}</span>
            {sync.state === 'failed' && sync.advice && (
                <span className="sync-advice">{sync.advice}</span>
            )}

            {(sync.state === 'retrying' || sync.state === 'failed') && (
                <>
                    {/* Offered while it is still trying, not only once it has
                        given up: somebody who knows the connection is back
                        should not have to sit out a backoff, and somebody who
                        wants their work in a file should not have to wait for
                        the app to despair first. */}
                    <button type="button" className="ap-link" onClick={() => retryNow()}>
                        Try again
                    </button>
                    {/* The file is written from the browser's storage, which
                        is what did not take these. */}
                    {!sync.unsaved && (
                        <button type="button" className="ap-link" onClick={onExport}>
                            Save to a file
                        </button>
                    )}
                </>
            )}

            {/* Only once it has given up. While it is still retrying the write
                may yet land, and offering to throw it away then would be
                offering to lose work that was never actually lost. A refused
                write is different: it can neither land nor leave, and it sits
                on top of what the store says until somebody drops it. */}
            {sync.state === 'failed' && !sync.unsaved && (
                <button type="button" className="ap-link" onClick={() => setConfirmingDiscard(true)}>
                    Discard them
                </button>
            )}

            {confirmingDiscard && (
                <ConfirmDialog
                    title="Discard these changes?"
                    message={`${refusedCount} change${refusedCount === 1 ? '' : 's'} the database refused to accept will be thrown away. The board already shows what the database holds — these are being kept only so you can retry them or take a copy. This cannot be undone; to keep them, cancel and use "Save to a file" first.`}
                    confirmLabel="Discard and reload"
                    onConfirm={() => { discardRefused(); window.location.reload(); }}
                    onCancel={() => setConfirmingDiscard(false)}
                />
            )}
        </div>
    );
}
