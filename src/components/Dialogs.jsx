import React, { useState } from 'react';
import useEscapeKey from '../hooks/useEscapeKey';

// Small in-app replacements for window.prompt / window.confirm. Native
// browser dialogs are unstyled OS chrome that looks wrong on stream (this is
// a broadcast companion tool — see CLAUDE.md) and can't be dismissed with the
// rest of the app's conventions. Originally private to RosterView; extracted
// once Free Agency needed the same prompt, since it had been falling back to
// a raw window.prompt.

export function TextPromptDialog({ title, placeholder, submitLabel = 'Add', initialValue = '', maxLength, error, onSubmit, onCancel }) {
    // Prefilled when the dialog is editing something that already has a value,
    // like renaming a board — retyping a name to change one letter is a chore.
    const [value, setValue] = useState(initialValue);
    useEscapeKey(onCancel);
    return (
        <div className="modal-overlay rv-inline-dialog" onClick={onCancel}>
            <div className="modal-content" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h2>{title}</h2>
                    <button className="close-btn" onClick={onCancel}>&times;</button>
                </div>
                <form onSubmit={e => { e.preventDefault(); if (value.trim()) onSubmit(value.trim()); }}>
                    <div className="modal-body">
                        <input
                            autoFocus
                            type="text"
                            value={value}
                            placeholder={placeholder}
                            maxLength={maxLength}
                            onChange={e => setValue(e.target.value)}
                        />
                        {error && <div className="ap-error" role="alert">{error}</div>}
                    </div>
                    <div className="modal-footer">
                        <button type="button" className="cancel-pill" onClick={onCancel}>Cancel</button>
                        <button type="submit" className="save-pill" disabled={!value.trim()}>{submitLabel}</button>
                    </div>
                </form>
            </div>
        </div>
    );
}

export function ConfirmDialog({ title, message, confirmLabel = 'Confirm', onConfirm, onCancel, children }) {
    useEscapeKey(onCancel);
    return (
        <div className="modal-overlay rv-inline-dialog" onClick={onCancel}>
            <div className="modal-content" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h2>{title}</h2>
                    <button className="close-btn" onClick={onCancel}>&times;</button>
                </div>
                <div className="modal-body"><p>{message}</p>{children}</div>
                <div className="modal-footer">
                    <button className="cancel-pill" onClick={onCancel}>Cancel</button>
                    <button className="save-pill" onClick={onConfirm}>{confirmLabel}</button>
                </div>
            </div>
        </div>
    );
}
