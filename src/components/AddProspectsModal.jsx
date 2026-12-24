import { ensureAllPlayers } from '../utils/seasonPlayers';
import React, { useState, useRef, useEffect } from 'react';
import useEscapeKey from '../hooks/useEscapeKey';
import { parseProspectCSV, CSV_TEMPLATE } from '../utils/prospects';
import { PLAYER_TAGS } from '../utils/playerTags';
import { createRow, refresh, isPlayer, statusOf } from '../utils/reviewRow';
import { nameKey } from '../utils/nameMatcher';
import { canonicalPosition } from '../utils/positionTaxonomy';
import { draftYear as classYear } from '../utils/appSettings';
import PlayerReview from './PlayerReview';

/**
 * Adding prospects, in two steps.
 *
 * Step 1 gets the names down fast — the live case is an analyst watching a
 * game, hearing a name he doesn't have, and wanting it on the board before the
 * next snap. Name, position, school; Tab across, Enter for the next row.
 *
 * Step 2 verifies. BOTH entry paths land here — typed rows and an imported
 * CSV — and nothing is written until it is submitted, so an import is a
 * proposal rather than a bulk write you have to clean up afterwards. A CSV
 * may carry the enrichment columns too, in which case it arrives prefilled.
 *
 * Step 2 lists the rows with who each is taken to be; the review element edits
 * the selected one, with his numbers and what you make of him below.
 */

// The same symbols the scouting card marks remarks with (see LIST_FIELDS in
// ScoutingControls) — a strength has to read as a strength wherever it is
// written, not only where it is displayed.
const BULLETS = [
    { key: 'strengths', label: 'Add strength', symbol: '+', cls: 'strength' },
    { key: 'weaknesses', label: 'Add weakness', symbol: '−', cls: 'weakness' },
    { key: 'notes', label: 'Add note', symbol: '•', cls: 'note' },
];

const NUMBERS = [
    { key: 'round', label: 'Round' },
    { key: 'tier', label: 'Tier' },
    { key: 'rank', label: 'Total Rank' },
    { key: 'matrixTotal', label: 'Matrix Total' },
    { key: 'matrixPosition', label: 'Matrix Pos' },
];

const blankRow = (seed = {}) => ({
    name: '', position: '', school: '',
    tag: null, round: '', tier: '', rank: '', matrixTotal: '', matrixPosition: '',
    strengths: [], weaknesses: [], notes: [],
    // Who he is taken to be, from the verification step on.
    review: null,
    ...seed,
});

// A CSV cell for a field the form renders as a choice, not free text.
const seedTag = (raw) => {
    const v = String(raw ?? '').trim().toLowerCase();
    return PLAYER_TAGS.some(t => t.id === v) ? v : null;
};

const STATUS = { perfect: 'already known', chosen: 'picked', new: 'new', open: 'choose who' };

const withReview = (row, review) => ({
    ...row, review,
    name: review.fields.name ?? '', position: review.fields.position ?? '', school: review.fields.school ?? '',
});

const reviewed = row => withReview(row, createRow('scouting',
    { id: row.id, name: row.name, position: row.position, school: row.school }, { draftYear: classYear() }));

/** The same player twice in one batch. */
const sameAs = r => (isPlayer(r.review) ? r.review.choice
    : `${nameKey(r.name)}|${canonicalPosition(r.position)}|${r.school.trim().toLowerCase()}`);

export default function AddProspectsModal({ isOpen, onClose, onSubmit, onOpenPlayer, initialRows = null }) {
    // Somebody outside this season's pool must be found, not added twice.
    // Nothing is submitted until the search covers every player.
    const [everyone, setEveryone] = useState(false);
    const [selected, setSelected] = useState(0);
    const [step, setStep] = useState('entry');
    // Pre-filled when somebody else collected the names — an import hands over
    // the rows its file named that no board knows, rather than dropping them.
    // Mounted fresh each time it opens, so a lazy initialiser is enough.
    const [rows, setRows] = useState(() => (
        initialRows?.length ? initialRows.map(r => blankRow(r)) : [blankRow(), blankRow(), blankRow()]
    ));
    const [error, setError] = useState('');
    const nameRefs = useRef([]);

    useEffect(() => {
        if (!isOpen) return;
        ensureAllPlayers().then(() => {
            setEveryone(true);
            setRows(prev => prev.map(r => (r.review ? withReview(r, refresh(r.review)) : r)));
        }, () => setEveryone(false));
    }, [isOpen]);
    useEscapeKey(onClose, isOpen);

    const setRow = (i, patch) => setRows(prev => prev.map((r, j) => (j === i ? { ...r, ...patch } : r)));

    const filled = rows.filter(r => r.name.trim());

    // ---- step 1: entry -----------------------------------------------------

    const isEmptyRow = (r) => !r.name.trim() && !r.position.trim() && !r.school.trim();

    const focusName = (i) => requestAnimationFrame(() => nameRefs.current[i]?.focus());

    const handleEntryKeyDown = (e, i) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        // Enter on a row you haven't typed anything into means "that's all of
        // them" — the same gesture as pressing the button, without reaching
        // for the mouse.
        if (isEmptyRow(rows[i])) return toVerify();
        if (i === rows.length - 1) {
            setRows(prev => [...prev, blankRow()]);
            focusName(i + 1);
        } else {
            focusName(i + 1);
        }
    };

    const toVerify = () => {
        if (!filled.length) return setError('Add at least one player.');
        setError('');
        verify(filled);
    };

    const verify = (list) => {
        const next = list.map(reviewed);
        setRows(next);
        setSelected(Math.max(0, next.findIndex(r => statusOf(r.review) === 'open')));
        setStep('verify');
    };

    // Back to typing shows what was typed, not what a selection filled in.
    const toEntry = () => {
        setRows(prev => prev.map(r => (r.review
            ? { ...r, name: r.review.entered.name ?? '', position: r.review.entered.position ?? '', school: r.review.entered.school ?? '', review: null }
            : r)));
        setStep('entry');
    };

    const handleCSV = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const parsed = parseProspectCSV(await file.text());
        if (!parsed.length) {
            return setError('No players found in that file. Expected name,position,school on each line.');
        }
        // Straight to verification: an import proposes, it doesn't commit.
        setError('');
        verify(parsed.map(p => blankRow({ ...p, tag: seedTag(p.tag) })));
    };

    const downloadTemplate = () => {
        const url = URL.createObjectURL(new Blob([CSV_TEMPLATE], { type: 'text/csv' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = 'prospects_template.csv';
        a.click();
        URL.revokeObjectURL(url);
    };

    // ---- step 2: verification ----------------------------------------------

    const first = new Map();
    const earlier = rows.map((r, i) => {
        if (!r.review) return -1;
        const key = sameAs(r);
        if (first.has(key)) return first.get(key);
        first.set(key, i);
        return -1;
    });
    const blocked = rows.map((r, i) => !!r.review && (!r.name.trim() || statusOf(r.review) === 'open' || earlier[i] >= 0));
    const blockedCount = blocked.filter(Boolean).length;

    const removeRow = (i) => {
        setRows(prev => prev.filter((_, j) => j !== i));
        setSelected(s => Math.max(0, s > i ? s - 1 : Math.min(s, rows.length - 2)));
    };

    const addBullet = (i, key) => setRow(i, { [key]: [...rows[i][key], ''] });
    const setBullet = (i, key, j, value) =>
        setRow(i, { [key]: rows[i][key].map((b, k) => (k === j ? value : b)) });
    const removeBullet = (i, key, j) =>
        setRow(i, { [key]: rows[i][key].filter((_, k) => k !== j) });

    const submit = () => {
        if (blockedCount) return;
        onSubmit(rows.map(({ review, ...r }) => ({
            ...r,
            playerId: isPlayer(review) ? review.choice : null,
            name: r.name.trim(),
            position: r.position.trim().toUpperCase(),
            school: r.school.trim(),
            strengths: r.strengths.map(s => s.trim()).filter(Boolean),
            weaknesses: r.weaknesses.map(s => s.trim()).filter(Boolean),
            notes: r.notes.map(s => s.trim()).filter(Boolean),
        })));
        onClose();
    };

    const openExisting = ({ id, name }) => { onOpenPlayer?.({ id, name }); onClose(); };
    const current = step === 'verify' ? rows[selected] : null;

    // After every hook, so the hook order never changes with visibility.
    if (!isOpen) return null;

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-content add-prospects" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h2>{step === 'entry' ? 'Add Prospects' : `Verify ${rows.length} Player${rows.length === 1 ? '' : 's'}`}</h2>
                    <button className="close-button" onClick={onClose}>&times;</button>
                </div>

                {error && <div className="ap-error">{error}</div>}

                {step === 'entry' ? (
                    <>
                        <p className="ap-hint">
                            Tab moves between fields, Enter starts the next row. Enter on an
                            empty row moves on to verification.
                        </p>
                        <div className="ap-entry-grid">
                            <span className="ap-col-head">Name</span>
                            <span className="ap-col-head">Position</span>
                            <span className="ap-col-head">School</span>
                            {rows.map((r, i) => (
                                <React.Fragment key={i}>
                                    <input
                                        ref={el => { nameRefs.current[i] = el; }}
                                        className="text-input" value={r.name} autoFocus={i === 0}
                                        placeholder="Player name"
                                        onChange={e => setRow(i, { name: e.target.value })}
                                        onKeyDown={e => handleEntryKeyDown(e, i)}
                                    />
                                    <input
                                        className="text-input" value={r.position} placeholder="e.g. EDGE"
                                        onChange={e => setRow(i, { position: e.target.value })}
                                        onKeyDown={e => handleEntryKeyDown(e, i)}
                                    />
                                    <input
                                        className="text-input" value={r.school} placeholder="e.g. Georgia"
                                        onChange={e => setRow(i, { school: e.target.value })}
                                        onKeyDown={e => handleEntryKeyDown(e, i)}
                                    />
                                </React.Fragment>
                            ))}
                        </div>

                        <div className="modal-actions ap-actions">
                            <label className="action-button secondary ap-file">
                                Import CSV…
                                <input type="file" accept=".csv" onChange={handleCSV} hidden />
                            </label>
                            <button type="button" className="action-button secondary" onClick={downloadTemplate}>
                                CSV template
                            </button>
                            <div style={{ flex: 1 }} />
                            <button type="button" className="action-button secondary" onClick={onClose}>Cancel</button>
                            <button type="button" className="action-button primary" onClick={toVerify}>
                                Review {filled.length || ''}
                            </button>
                        </div>
                    </>
                ) : (
                    <>
                        <ul className="ap-verify-list">
                            {rows.map((r, i) => (
                                <li key={i}>
                                    <button type="button" aria-current={i === selected}
                                        className={`ap-item ${i === selected ? 'selected' : ''} ${blocked[i] ? 'blocked' : ''}`}
                                        onClick={() => setSelected(i)}>
                                        <span className="up-match-name">{r.name || '(no name)'}</span>
                                        <span className="up-match-meta">{[r.position, r.school].filter(Boolean).join(' · ')}</span>
                                        <span className="ap-status">
                                            {earlier[i] >= 0 ? `same as row ${earlier[i] + 1}` : STATUS[statusOf(r.review)]}
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ul>

                        {current?.review && (
                            <div className="ap-detail" key={selected}>
                                <PlayerReview row={current.review} onOpenPlayer={openExisting}
                                    onChange={next => setRows(prev => prev.map((r, j) => (j === selected ? withReview(r, next) : r)))}>
                                    <div className="ap-row">
                                        <div className="ap-tags">
                                            {PLAYER_TAGS.map(t => (
                                                <button
                                                    key={t.id} type="button" title={t.title}
                                                    className={`ap-tag-btn ${current.tag === t.id ? 'active' : ''}`}
                                                    onClick={() => setRow(selected, { tag: current.tag === t.id ? null : t.id })}
                                                >{t.symbol}</button>
                                            ))}
                                        </div>
                                        <button type="button" className="ap-remove" title="Remove this player"
                                            onClick={() => removeRow(selected)}>&times;</button>
                                    </div>

                                    <div className="ap-row ap-row-numbers">
                                        {NUMBERS.map(f => (
                                            <label key={f.key} className="ap-num">
                                                <span>{f.label}</span>
                                                <input type="number" min="1" className="text-input" value={current[f.key]}
                                                    onChange={e => setRow(selected, { [f.key]: e.target.value })} />
                                            </label>
                                        ))}
                                    </div>

                                    <div className="ap-row ap-row-remarks">
                                        {BULLETS.map(b => (
                                            <button key={b.key} type="button"
                                                className={`ap-add-btn ${b.cls}`}
                                                onClick={() => addBullet(selected, b.key)}>
                                                <span className="ap-add-symbol" aria-hidden="true">{b.symbol}</span>
                                                {b.label}
                                            </button>
                                        ))}
                                    </div>

                                    {BULLETS.some(b => current[b.key].length > 0) && (
                                        <div className="ap-bullets">
                                            {BULLETS.map(b => current[b.key].map((text, j) => (
                                                <div key={`${b.key}-${j}`} className={`ap-bullet ${b.cls}`}>
                                                    <span className="ap-bullet-symbol" aria-label={b.label}>{b.symbol}</span>
                                                    <input className="text-input" value={text} autoFocus
                                                        placeholder={b.label.replace('Add ', '')}
                                                        onChange={e => setBullet(selected, b.key, j, e.target.value)} />
                                                    <button type="button" className="ap-remove"
                                                        onClick={() => removeBullet(selected, b.key, j)}>&times;</button>
                                                </div>
                                            )))}
                                        </div>
                                    )}
                                </PlayerReview>
                            </div>
                        )}

                        <div className="modal-actions ap-actions">
                            <button type="button" className="action-button secondary" onClick={toEntry}>
                                Back
                            </button>
                            <div style={{ flex: 1 }} />
                            {blockedCount > 0 && (
                                <span className="ap-blocked-note">
                                    {blockedCount} row{blockedCount === 1 ? '' : 's'} still to resolve
                                </span>
                            )}
                            <button type="button" className="action-button primary"
                                disabled={!everyone || blockedCount > 0 || !rows.length} onClick={submit}>
                                Add {rows.length} to board
                            </button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
