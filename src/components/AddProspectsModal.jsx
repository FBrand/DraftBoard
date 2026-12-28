import { ensureAllPlayers } from '../utils/seasonPlayers';
import React, { useState, useRef, useEffect } from 'react';
import PositionInput from './PositionInput';
import useEscapeKey from '../hooks/useEscapeKey';
import { parseProspectCSV, CSV_TEMPLATE } from '../utils/prospects';
import { PLAYER_TAGS } from '../utils/playerTags';
import { createRow, refresh, isPlayer, repeats, unresolved, reviewHeading } from '../utils/reviewRow';
import { draftYear as classYear } from '../utils/appSettings';
import ImportReview from './ImportReview';
import { loadRegistry } from '../utils/playerRegistry';
import { downloadText } from '../utils/download';
import { readCsvFile } from '../utils/csvFile';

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

let rowKeys = 0;
const blankRow = (seed = {}) => ({
    key: (rowKeys += 1),
    name: '', position: '', positionOverride: '', school: '',
    tag: null, round: '', tier: '', rank: '', matrixTotal: '', matrixPosition: '',
    strengths: [], weaknesses: [], notes: [],
    // Who he is taken to be, from the verification step on.
    review: null,
    ...seed,
});

const isEmptyRow = r => !r.name.trim() && !r.position.trim() && !r.school.trim();

/** At least three rows to type in, and always a blank one under the last used. */
const padded = (rows) => {
    const out = [...rows];
    while (out.length < 3 || !isEmptyRow(out[out.length - 1])) out.push(blankRow());
    return out;
};

// A CSV cell for a field the form renders as a choice, not free text.
const seedTag = (raw) => {
    const v = String(raw ?? '').trim().toLowerCase();
    return PLAYER_TAGS.some(t => t.id === v) ? v : null;
};

const withReview = (row, review) => ({
    ...row, review,
    name: review.fields.name ?? '', position: review.fields.position ?? '', school: review.fields.school ?? '',
    positionOverride: review.fields.positionOverride ?? '',
});

const reviewed = (row, players) => withReview(row, createRow('scouting',
    { id: row.id, name: row.name, position: row.position, school: row.school }, { draftYear: classYear() }, players));

export default function AddProspectsModal({ isOpen, onClose, onSubmit, initialRows = null, boardLocked = false }) {
    // Somebody outside this season's pool must be found, not added twice.
    // Nothing is submitted until the search covers every player.
    const [everyone, setEveryone] = useState(false);
    // An imported board file arrives as rows and goes straight to verification.
    // Mounted fresh each time it opens, so a lazy initialiser is enough.
    const [step, setStep] = useState(initialRows?.length ? 'verify' : 'entry');
    const [rows, setRows] = useState(() => {
        if (!initialRows?.length) return padded([]);
        const players = loadRegistry();
        return initialRows.map(r => reviewed(blankRow(r), players));
    });
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const nameRefs = useRef([]);

    useEffect(() => {
        if (!isOpen) return;
        ensureAllPlayers().then(() => {
            setEveryone(true);
            const players = loadRegistry();
            setRows(prev => prev.map(r => (r.review ? withReview(r, refresh(r.review, players)) : r)));
        }, () => setEveryone(false));
    }, [isOpen]);
    useEscapeKey(onClose, isOpen);

    const setRow = (i, patch) => setRows((prev) => {
        const next = prev.map((r, j) => (j === i ? { ...r, ...patch } : r));
        return step === 'entry' ? padded(next) : next;
    });

    const filled = rows.filter(r => r.name.trim());

    // ---- step 1: entry -----------------------------------------------------

    const focusName = (i) => requestAnimationFrame(() => nameRefs.current[i]?.focus());

    const handleEntryKeyDown = (e, i) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        // Enter on a row you haven't typed anything into means "that's all of
        // them" — the same gesture as pressing the button, without reaching
        // for the mouse.
        if (isEmptyRow(rows[i])) return toVerify();
        focusName(i + 1);
    };

    const toVerify = () => {
        if (!filled.length) return setError('Add at least one player.');
        setError('');
        verify(filled);
    };

    const verify = (list) => {
        const players = loadRegistry();
        const next = list.map(row => reviewed(row, players));
        setRows(next);
        setStep('verify');
    };

    // Back to typing shows what was typed, not what a selection filled in.
    const toEntry = () => {
        setRows(prev => padded(prev.map(r => (r.review
            ? { ...r, name: r.review.entered.name ?? '', position: r.review.entered.position ?? '', school: r.review.entered.school ?? '', review: null }
            : r))));
        setStep('entry');
    };

    const handleCSV = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const parsed = parseProspectCSV(await readCsvFile(file));
        if (!parsed.length) {
            return setError('No players found in that file. Expected name,position,school on each line.');
        }
        // Straight to verification: an import proposes, it doesn't commit.
        setError('');
        verify(parsed.map(p => blankRow({ ...p, tag: seedTag(p.tag) })));
    };

    const downloadTemplate = () => {
        downloadText('prospects_template.csv', CSV_TEMPLATE);
    };

    // ---- step 2: verification ----------------------------------------------

    const reviews = rows.map(r => r.review);
    const repeatOf = repeats(reviews.filter(Boolean));
    const blockedCount = step === 'verify'
        ? reviews.filter((r, i) => r && unresolved(r, repeatOf[i])).length
        : 0;

    const removeRow = i => setRows(prev => prev.filter((_, j) => j !== i));

    const addBullet = (i, key) => setRow(i, { [key]: [...rows[i][key], ''] });
    const setBullet = (i, key, j, value) =>
        setRow(i, { [key]: rows[i][key].map((b, k) => (k === j ? value : b)) });
    const removeBullet = (i, key, j) =>
        setRow(i, { [key]: rows[i][key].filter((_, k) => k !== j) });

    // Stays open until what was asked is done: a review that failed must not be lost.
    const submit = async () => {
        if (blockedCount || busy) return;
        setBusy(true);
        setError('');
        const answered = rows.map(({ review, ...r }) => ({
            ...r,
            playerId: isPlayer(review) ? review.choice : null,
            name: r.name.trim(),
            position: r.position.trim().toUpperCase(),
            positionOverride: r.positionOverride.trim().toUpperCase(),
            school: r.school.trim(),
            strengths: r.strengths.map(s => s.trim()).filter(Boolean),
            weaknesses: r.weaknesses.map(s => s.trim()).filter(Boolean),
            notes: r.notes.map(s => s.trim()).filter(Boolean),
        }));
        try {
            await onSubmit(answered);
            onClose();
        } catch (err) {
            setError(err?.message ?? 'That did not work.');
        } finally {
            setBusy(false);
        }
    };

    // After every hook, so the hook order never changes with visibility.
    if (!isOpen) return null;

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-content add-prospects" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    {step === 'entry' ? <h2>Add Prospects</h2> : (
                        <h2>{reviewHeading(blockedCount, everyone)}<span className="ap-title">{rows.length} player{rows.length === 1 ? '' : 's'} to add</span></h2>
                    )}
                    <button className="close-button" onClick={onClose}>&times;</button>
                </div>

                {error && <div className="ap-error">{error}</div>}
                {boardLocked && (
                    <div className="ap-error">
                        You cannot change this board: the players join the season, but their round,
                        tier, tag and order are not stored on it.
                    </div>
                )}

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
                                    <PositionInput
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
                        <ImportReview reviews={reviews} ids={rows.map(r => r.key)} ready={everyone} data={i => rows[i]}
                            onReview={(i, next) => setRows(prev => prev.map((r, j) => (j === i ? withReview(r, next) : r)))}
                            extras={(i) => {
                                const r = rows[i];
                                return {
                                    head: (
                                        <>
                                        <div className="ap-tags">
                                            {PLAYER_TAGS.map(t => (
                                                <button
                                                    key={t.id} type="button" title={t.title}
                                                    className={`ap-tag-btn ${r.tag === t.id ? 'active' : ''}`}
                                                    onClick={() => setRow(i, { tag: r.tag === t.id ? null : t.id })}
                                                >{t.symbol}</button>
                                            ))}
                                        </div>
                                        <button type="button" className="ap-remove" title="Remove this player"
                                            onClick={() => removeRow(i)}>&times;</button>
                                        </>
                                    ),
                                    body: (
                                        <>

                                    <div className="ap-row ap-row-numbers">
                                        {NUMBERS.map(f => (
                                            <label key={f.key} className="ap-num">
                                                <span>{f.label}</span>
                                                <input type="number" min="1" className="text-input" value={r[f.key]}
                                                    onChange={e => setRow(i, { [f.key]: e.target.value })} />
                                            </label>
                                        ))}
                                    </div>

                                    <div className="ap-row ap-row-remarks">
                                        {BULLETS.map(b => (
                                            <button key={b.key} type="button"
                                                className={`ap-add-btn ${b.cls}`}
                                                onClick={() => addBullet(i, b.key)}>
                                                <span className="ap-add-symbol" aria-hidden="true">{b.symbol}</span>
                                                {b.label}
                                            </button>
                                        ))}
                                    </div>

                                    {BULLETS.some(b => r[b.key].length > 0) && (
                                        <div className="ap-bullets">
                                            {BULLETS.map(b => r[b.key].map((text, j) => (
                                                <div key={`${b.key}-${j}`} className={`ap-bullet ${b.cls}`}>
                                                    <span className="ap-bullet-symbol" aria-label={b.label}>{b.symbol}</span>
                                                    <input className="text-input" value={text} autoFocus
                                                        placeholder={b.label.replace('Add ', '')}
                                                        onChange={e => setBullet(i, b.key, j, e.target.value)} />
                                                    <button type="button" className="ap-remove"
                                                        onClick={() => removeBullet(i, b.key, j)}>&times;</button>
                                                </div>
                                            )))}
                                        </div>
                                    )}
                                        </>
                                    ),
                                };
                            }} />

                        <div className="modal-actions ap-actions">
                            <button type="button" className="action-button secondary" onClick={toEntry}>
                                Back
                            </button>
                            <div style={{ flex: 1 }} />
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
