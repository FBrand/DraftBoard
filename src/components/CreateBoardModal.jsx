import React, { useState, useRef } from 'react';
import useEscapeKey from '../hooks/useEscapeKey';

const CSV = 'csv';

/** A copy starts out seen by whoever sees the one it is taken from. */
const seenBy = board => (board?.authorId ? board.visibility ?? 'expert' : board ? 'public' : 'expert');

/**
 * Making a new board, or a copy of one: its name, what it starts from, and, for an
 * expert, whose it is and who sees it. A visitor's board is their own, in their
 * browser, so neither is asked of them.
 *
 * @param {Array} boards    those a board can start from
 * @param {Array|null} experts  `{id, name}` to choose the author from; null for a visitor
 * @param {string} from     the board to copy, or '' for an empty one
 */
export default function CreateBoardModal({ isOpen, onClose, onCreate, boards = [], experts = null, me = null, from = '' }) {
    const [label, setLabel] = useState('');
    const [start, setStart] = useState(from);
    const [author, setAuthor] = useState(me);
    const [visibility, setVisibility] = useState(() => seenBy(boards.find(b => b.id === from)));
    const [file, setFile] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const fileRef = useRef(null);

    useEscapeKey(onClose, isOpen);
    if (!isOpen) return null;

    const ready = !!label.trim() && !busy && (start !== CSV || !!file);

    const chooseStart = (value) => {
        setStart(value);
        setVisibility(seenBy(boards.find(b => b.id === value)));
    };

    const submit = async (e) => {
        e.preventDefault();
        if (!ready) return;
        setBusy(true);
        setError(null);
        try {
            await onCreate({
                label: label.trim(),
                ...(experts ? { authorId: author, visibility } : {}),
                ...(start === CSV ? { file } : { copyOf: start || null }),
            });
            onClose();
        } catch (err) {
            // Stays open, says why. A refusal used to close nothing and
            // report nothing, which reads as the button not working.
            setError(err?.message ?? 'Could not create that board.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-content new-board" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h2>New Board</h2>
                    <button className="close-button" onClick={onClose}>&times;</button>
                </div>

                <form onSubmit={submit} className="picks-form">
                    <div className="form-group">
                        <label>Board Name</label>
                        <input
                            type="text"
                            aria-label="Board Name"
                            value={label}
                            onChange={e => setLabel(e.target.value)}
                            placeholder="e.g. Ryan"
                            autoFocus
                            className="text-input"
                        />
                    </div>

                    <div className="form-group">
                        <label>Start From</label>
                        <select aria-label="Start From" value={start} onChange={e => chooseStart(e.target.value)} className="text-input">
                            <option value="">Empty — every player starts unranked</option>
                            <option value={CSV}>CSV file</option>
                            {boards.map(b => <option key={b.id} value={b.id}>Copy of {b.label}</option>)}
                        </select>
                        {start === CSV && (
                            <div className="cb-file-row">
                                <button type="button" className="action-button secondary" onClick={() => fileRef.current?.click()}>
                                    Choose file…
                                </button>
                                <span className="cb-file-name">{file ? file.name : 'No file chosen'}</span>
                                <input
                                    type="file"
                                    accept=".csv"
                                    ref={fileRef}
                                    hidden
                                    onChange={e => setFile(e.target.files?.[0] ?? null)}
                                />
                            </div>
                        )}
                    </div>

                    {experts && (
                        <>
                            <div className="form-group">
                                <label>Author</label>
                                <select aria-label="Author" value={author ?? ''} onChange={e => setAuthor(e.target.value)} className="text-input">
                                    {experts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                                </select>
                            </div>
                            <div className="form-group">
                                <label>Who can see it</label>
                                <select
                                    aria-label="Who can see it"
                                    value={visibility}
                                    onChange={e => setVisibility(e.target.value)}
                                    className="text-input visibility-select"
                                >
                                    <option value="expert">Experts only — while you're still working on it</option>
                                    {/* Held by nobody, another's board is every expert's to see until claimed. */}
                                    <option value="private">{author === me ? 'Just you' : 'Only the author, once claimed; until then every expert'}</option>
                                    <option value="public">Everyone, including viewers</option>
                                </select>
                            </div>
                        </>
                    )}

                    {error && <div className="ap-error">{error}</div>}

                    <div className="modal-actions" style={{ marginTop: 20 }}>
                        <div style={{ flex: 1 }} />
                        <button type="button" className="action-button secondary" onClick={onClose}>Cancel</button>
                        <button type="submit" className="action-button primary" disabled={!ready}>
                            {busy ? 'Creating…' : 'Create Board'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
