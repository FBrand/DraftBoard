import React, { useEffect, useState } from 'react';
import { ConfirmDialog } from './Dialogs';
import { draftLead, iAmLead, claimLead, releaseLead, leadPending, hasOwnDraft } from '../utils/roles';
import { isShared, myId } from '../utils/session';
import { isExpert } from '../utils/permissions';
import { authorById, followAdmins, followInvites, isAdminEmail, ownerRevokedLocally } from '../utils/people';
import { currentUser } from '../utils/auth';

/**
 * Who is running the live draft, and whether you are watching him.
 *
 * A broadcast has one draft board. Two experts picking into the same document
 * would overwrite each other mid-round, so exactly one holds the LEAD and his
 * picks are the ones that reach the database. Everybody else follows him — which
 * is the default, because a draft in progress is what the show is about — or
 * chooses to work on a draft of his own that never leaves his machine.
 *
 * Only shown where there is a shared database to lead on. A local-only build has
 * one person and nothing to coordinate, and a control that says "claim the lead"
 * to somebody who is alone is noise.
 */
export default function LeadControl({ seasonId, onChange, independent = false, onIndependent }) {
    const holder = seasonId ? draftLead(seasonId) : null;
    const mine = !!seasonId && iAmLead(seasonId);
    const me = myId();
    const canLead = !!me && isExpert();

    // Whether the holder still has his invite, which only an expert may read.
    const othersLead = isShared() && canLead && !!holder && !mine;
    const [, setHeard] = useState(0);
    const [releasing, setReleasing] = useState(false);
    const [restarting, setRestarting] = useState(false);
    useEffect(() => (othersLead ? followInvites(() => setHeard(n => n + 1)) : undefined), [othersLead]);
    useEffect(() => (othersLead ? followAdmins(() => setHeard(n => n + 1)) : undefined), [othersLead]);

    if (!isShared() || !seasonId) return null;
    const gone = othersLead && ownerRevokedLocally(holder);

    // A name where the holder has an author record, the raw id otherwise —
    // never nothing, because "somebody else is leading" with no idea who is
    // worse than a bare id.
    const holderName = holder ? (authorById(holder)?.name ?? holder) : null;

    const act = (fn) => () => { fn(seasonId, () => onChange?.()); onChange?.(); };

    // Not shown as done until the store says so: a claim can be refused.
    const asked = leadPending(seasonId);
    if (asked) {
        return <span className="lead-control">{asked === 'claim' ? 'Claiming the lead…' : 'Releasing the lead…'}</span>;
    }

    if (independent) {
        return (
            <span className="lead-control">
                Your own draft
                <button type="button" className="action-pill" onClick={() => onIndependent(false)}
                    title="Show the live draft. Yours is kept as it is.">
                    Follow the live draft
                </button>
            </span>
        );
    }

    const kept = hasOwnDraft(seasonId);
    const goAlone = (
        <>
            <button type="button" className="action-pill" onClick={() => onIndependent(true)}
                title={kept ? 'Back to your own draft, as you left it.' : 'Make your own picks from here. They stay on this machine.'}>
                Draft on your own
            </button>
            {kept && (
                <button type="button" className="action-pill" onClick={() => setRestarting(true)}
                    title="Replace your own draft with the live one and carry on from there.">
                    Start yours again from here
                </button>
            )}
            {restarting && (
                <ConfirmDialog
                    title="Start your own draft again?"
                    message="Your earlier solo picks are replaced by the live draft as it stands. This cannot be undone."
                    confirmLabel="Start again"
                    onCancel={() => setRestarting(false)}
                    onConfirm={() => { setRestarting(false); onIndependent(true, { fresh: true }); }}
                />
            )}
        </>
    );

    if (!canLead) {
        // A viewer. He follows by construction: he cannot write the shared draft
        // whatever this says, so the only useful thing is who he is watching.
        return (
            <span className="lead-control lead-following" title="The live draft you are following">
                {holder ? `Following ${holderName}` : 'No live draft yet'}
                {goAlone}
            </span>
        );
    }

    if (mine) {
        return (
            <span className="lead-control lead-mine">
                <strong>You are leading</strong>
                <button type="button" className="action-pill" onClick={act(releaseLead)}
                    title="Give up the lead. Your picks stay exactly where they are, and whoever claims it next continues from there.">
                    Release lead
                </button>
            </span>
        );
    }

    if (gone) {
        const takeOver = () => {
            claimLead(seasonId, () => onChange?.(), { revoked: ownerRevokedLocally });
            onChange?.();
        };
        return (
            <span className="lead-control">
                {holderName} no longer has access
                <button type="button" className="action-pill" onClick={takeOver}
                    title="Run the live draft from where it stands.">
                    Take the lead
                </button>
                {goAlone}
            </span>
        );
    }

    if (holder) {
        // Deliberately no "take the lead" here. It is his to release — a draft
        // changing hands under the man running it is precisely what should not
        // happen live on air.
        return (
            <span className="lead-control lead-following" title="His picks are the live draft.">
                Following <strong>{holderName}</strong>
                {isAdminEmail(currentUser()?.email) && (
                    <button type="button" className="action-pill"
                        onClick={() => setReleasing(true)}
                        title="For a lead who is away. Their picks stay where they are.">
                        Release their lead
                    </button>
                )}
                {goAlone}
                {releasing && (
                    <ConfirmDialog
                        title={`Release ${holderName}'s lead?`}
                        message="Their picks stay where they are, and the draft has no lead until somebody claims it. Do this only if they are away."
                        confirmLabel="Release their lead"
                        onCancel={() => setReleasing(false)}
                        onConfirm={() => {
                            setReleasing(false);
                            releaseLead(seasonId, () => onChange?.(), { asAdmin: true });
                            onChange?.();
                        }}
                    />
                )}
            </span>
        );
    }

    return (
        <span className="lead-control">
            <button type="button" className="action-pill" onClick={act(claimLead)}
                title="Run the live draft. Your picks reach everybody; nobody else's do.">
                Claim the lead
            </button>
            {goAlone}
        </span>
    );
}
