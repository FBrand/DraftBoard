import { ConfirmDialog } from './Dialogs';
import { isExpert } from '../utils/permissions';
import React, { useEffect, useState } from 'react';
import useEscapeKey from '../hooks/useEscapeKey';
import { listSeasons, currentSeason, viewedSeason, chooseSeason, showSeason, moveShow } from '../utils/seasons';
import { startSeason, scrapSeason, othersWorkingIn } from '../utils/seasonChange';
import { listBoards } from '../utils/boardRegistry';
import { followAdmins, isAdminEmail } from '../utils/people';
import { currentUser } from '../utils/auth';

/**
 * Seasons, and the two ways to move between them.
 *
 * They are a stack. One season is CURRENT and writable; every season under it
 * is archived and read-only, because a board is the record of where somebody
 * had a player at the time and history does not get edited. What stays
 * editable on an old board is the evaluation — what you know about a player
 * keeps growing after the board that ranked him is done.
 *
 * Two moves, and they are not symmetrical, which is why they do not look
 * alike here. Starting a season is additive and safe: nothing is lost, the
 * outgoing season freezes and stays. Rolling back DELETES the current season
 * and everything on it, which is undone by starting the year again,
 * though the picks do not come back.
 */
export default function SeasonModal({ isOpen, onClose, onChanged }) {
    const [confirmingRollback, setConfirmingRollback] = useState(false);
    const [moving, setMoving] = useState(null);
    // Asked at every render: this is mounted before anybody is signed in.
    const expert = isExpert();
    const [, setHeard] = useState(0);
    useEffect(() => (isOpen && expert ? followAdmins(() => setHeard(n => n + 1)) : undefined), [isOpen, expert]);
    const admin = expert && isAdminEmail(currentUser()?.email);
    // Null until typed in: the next year is what rolling over almost always means.
    const [typed, setYear] = useState(null);
    const [busy, setBusy] = useState(false);
    const [opening, setOpening] = useState(null);
    const [error, setError] = useState(null);

    useEscapeKey(onClose, isOpen);
    if (!isOpen) return null;

    const seasons = listSeasons();
    const current = currentSeason();
    const year = typed ?? (current ? String(current.year + 1) : '');
    const show = showSeason();
    const viewing = viewedSeason();
    const previous = seasons.find(s => current && s.year < current.year) ?? null;

    // Reload rather than re-render. A season change swaps the roster, the
    // draft, free agency, the prospect pool and every board at once, and most
    // of those are held in memory — the draft class is read once at startup, the
    // repository keeps its own copy, free agency memoises its seeding. Asking
    // each of them to drop what it holds is a list that will be wrong the first
    // time somebody adds a stage. Clean slate already works this way.
    const done = () => { onChanged?.(); window.location.reload(); };

    const view = async (season) => {
        if (busy) return;
        setError(null);
        setBusy(true);
        setOpening(season.id);
        try {
            await chooseSeason(season.id);
            done();
        } catch (err) {
            setError(err.message);
            setBusy(false);
            setOpening(null);
        }
    };

    const create = (e) => {
        e.preventDefault();
        return enter(Number(year));
    };

    const enter = async (wanted) => {
        if (busy) return;
        setError(null);
        setBusy(true);
        try {
            const made = await startSeason(Number(wanted)).catch((err) => {
                setError(err.message);
                return undefined;
            });
            if (made === undefined) return;
            if (!made) {
                setError(seasons.some(s => s.year === Number(wanted))
                    ? `${wanted} is not ahead of the season you are in. Open it from the list to look at it.`
                    : 'Give a year, like 2027.');
                return;
            }
            done();
        } finally {
            setBusy(false);
        }
    };

    const rollBack = async () => {
        if (busy) return;
        setBusy(true);
        try {
            const out = await scrapSeason();
            if (!out.ok) {
                setError({
                    'nothing-underneath': 'There is no earlier season to go back to.',
                    'show-season': 'This is the season the show is in, so only an admin can remove it.',
                    unconfirmed: 'Your access has not been checked yet. Reconnect to edit.',
                    'lead-held': 'Somebody else holds the draft lead for this season, so it cannot be scrapped.',
                    'maintainer-held': 'Somebody else maintains an official chart of this season, so it cannot be scrapped.',
                    unread: 'Could not read what is stored, so nothing was changed. Try again.',
                }[out.reason] ?? out.message ?? 'Could not roll back.');
                return;
            }
            done();
        } finally {
            setBusy(false);
        }
    };

    // The confirm block names both seasons, and it outlives the thing it is
    // asking about: scrapSeason() succeeds, the season underneath becomes
    // current, and React re-renders this modal once more before the reload
    // lands. On that render there is no season underneath any more, so
    // `previous` is null and the copy that reads "{previous.year} becomes
    // current again" threw. The work had already been done correctly — the
    // error was purely in describing it, after the fact.
    const confirming = confirmingRollback && !!previous && !!current;

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-content season-modal" onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h2>Seasons</h2>
                    <button className="close-button" onClick={onClose}>&times;</button>
                </div>

                <div className="season-body">
                    {error && <div className="ap-error">{error}</div>}

                    <ul className="season-list">
                        {seasons.map(s => {
                            const isCurrent = s.id === current?.id;
                            const isViewing = s.id === viewing?.id;
                            return (
                                <li key={s.id} className={`season-row${isViewing ? ' viewing' : ''}`}>
                                    <button
                                        type="button"
                                        className="season-open"
                                        onClick={() => view(s)}
                                        disabled={isViewing || busy}
                                        title={isCurrent ? 'The season you are working in' : 'Look at this season'}
                                    >
                                        <span className="season-year">{s.year}</span>
                                        <span className={`season-tag ${isCurrent ? 'live' : 'archived'}`}>
                                            {isCurrent ? 'yours' : 'read-only'}
                                        </span>
                                        {s.id === show?.id && <span className="season-tag live">the show</span>}
                                        <span className="season-boards">
                                            {listBoards(s.id, { all: true }).length} board{listBoards(s.id, { all: true }).length === 1 ? '' : 's'}
                                        </span>
                                        {isViewing && <span className="season-viewing">open</span>}
                                        {opening === s.id && <span className="season-viewing">Opening…</span>}
                                    </button>
                                    {current && s.year > current.year && (
                                        <button type="button" className="ap-link" disabled={busy}
                                            onClick={() => enter(s.year)}>Work in {s.year}</button>
                                    )}
                                    {admin && s.id !== show?.id && (
                                        <button type="button" className="ap-link" disabled={busy}
                                            onClick={() => setMoving(s)}>Make it the show's</button>
                                    )}
                                </li>
                            );
                        })}
                    </ul>

                    {moving && (
                        <ConfirmDialog
                            title={`Move the show to ${moving.year}?`}
                            message="The official draft and what the audience sees move there. Other experts stay where they are."
                            confirmLabel="Move the show"
                            onCancel={() => setMoving(null)}
                            onConfirm={async () => { await moveShow(moving.id); done(); }}
                        />
                    )}

                    <>
                    <form className="season-new" onSubmit={create}>
                        <label htmlFor="season-year">Start a new season</label>
                        <div className="season-new-row">
                            <input
                                id="season-year"
                                type="number"
                                min="2000"
                                max="2999"
                                className="text-input"
                                placeholder="2027"
                                value={year}
                                onChange={e => setYear(e.target.value)}
                            />
                            <button type="submit" className="action-button primary" disabled={busy || !year}>
                                Roll over
                            </button>
                        </div>
                        <p className="season-note">
                            {current
                                ? (expert
                                    ? `You move into it, with a new board of your own. Others stay in ${current.year} until they move too.`
                                    : 'You move into it. It is kept in this browser.')
                                : 'The first season.'}
                        </p>
                    </form>

                    <div className="season-danger">
                        {!confirming ? (
                            <>
                                <button
                                    type="button"
                                    className="action-button danger"
                                    disabled={!previous || busy}
                                    onClick={() => setConfirmingRollback(true)}
                                >Roll back to {previous ? previous.year : 'the previous season'}</button>
                                <p className="season-note">
                                    {previous
                                        ? `Takes you back to ${previous.year}.`
                                        : 'Nothing to go back to — this is the only season.'}
                                </p>
                            </>
                        ) : (
                            <>
                                {!expert && <p className="season-warning">
                                    You go back to <strong>{previous.year}</strong>.{' '}
                                    {current.madeHere
                                        ? <>Everything you did in <strong>{current.year}</strong> is removed.</>
                                        : <>Your roster, free agency and draft for <strong>{current.year}</strong> are
                                            removed; what you placed and tagged on boards stays.</>}
                                </p>}
                                {expert && <p className="season-warning">
                                    You go back to <strong>{previous.year}</strong>. Your roster and free agency
                                    for <strong>{current.year}</strong> are wiped.{' '}
                                    {othersWorkingIn(current.id)
                                        ? <>Others are still working there, so the official ones and the picks stay.</>
                                        : <>
                                            Nobody else is there, so the official ones and the draft picks are wiped
                                            too and the season is hidden.
                                        </>}
                                    {' '}Players and rankings stay.
                                </p>}
                                <div className="season-confirm-row">
                                    <button type="button" className="action-button secondary"
                                        onClick={() => setConfirmingRollback(false)}>Stay in {current.year}</button>
                                    <button type="button" className="action-button danger" disabled={busy}
                                        onClick={rollBack}>Leave {current.year}</button>
                                </div>
                            </>
                        )}
                    </div>
                    </>
                </div>
            </div>
        </div>
    );
}
